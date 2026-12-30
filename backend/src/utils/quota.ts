import crypto from 'crypto';
import { ipKeyGenerator } from 'express-rate-limit';
import { UsageCount } from '../models/UsageCount';
import { safeError } from './safeError';

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;

export type Limit = {
  name: string;
  /** Who or what is counted. Stored hashed, so no address ends up in the database. */
  subject: string;
  max: number;
  /** Leave out for a total that never resets. */
  windowMs?: number;
};

const slot = ({ name, subject, windowMs }: Limit) => {
  const start = windowMs ? Math.floor(Date.now() / windowMs) : 0;
  const who = crypto.createHash('sha256').update(subject).digest('base64url');
  return {
    _id: `${name}:${windowMs ?? 'total'}:${start}:${who}`,
    expiresAt: windowMs ? new Date((start + 1) * windowMs) : undefined,
  };
};

/** Counts one use of a limit. `ok` is false once it is used up; `refund` gives the use back. */
const take = async (limit: Limit) => {
  const { _id, expiresAt } = slot(limit);
  const update = { $inc: { count: 1 }, ...(expiresAt ? { $setOnInsert: { expiresAt } } : {}) };
  const add = () => UsageCount.findOneAndUpdate({ _id }, update, { upsert: true, returnDocument: 'after' }).lean();
  const refund = async () => { await UsageCount.updateOne({ _id }, { $inc: { count: -1 } }); };
  const counted = await add().catch((error) => {
    // Two first uses at the same moment: the second finds the counter there.
    if ((error as { code?: number }).code === 11000) return add();
    throw error;
  });
  return { ok: (counted?.count ?? 0) <= limit.max, refund };
};

const noRefund = async () => {};

/**
 * Counts one use of every limit, or of none when any is used up. A database hiccup lets the
 * request through: these limits stop abuse and must not lock everyone out.
 */
export const takeQuota = async (limits: Limit[]): Promise<{ ok: boolean; refund: () => Promise<void> }> => {
  const taken: Array<() => Promise<void>> = [];
  const refund = async () => {
    await Promise.all(taken.splice(0).map((undo) => undo()))
      .catch((error) => console.error('Quota refund error:', safeError(error)));
  };
  try {
    for (const limit of limits) {
      const result = await take(limit);
      taken.push(result.refund);
      if (!result.ok) {
        await refund();
        return { ok: false, refund: noRefund };
      }
    }
    return { ok: true, refund };
  } catch (error) {
    console.error('Quota error:', safeError(error));
    return { ok: true, refund };
  }
};

const network = (ip?: string) => ipKeyGenerator(ip ?? '');

const KNOWN_NETWORK_MS = 30 * DAY;

const knownKey = (email: string, ip?: string) =>
  `known:${crypto.createHash('sha256').update(`${email}|${network(ip)}`).digest('base64url')}`;

/** Remembers where an account was really used, after a correct password or emailed code. */
export const rememberNetwork = async (email: string, ip?: string): Promise<void> => {
  await UsageCount.updateOne(
    { _id: knownKey(email, ip) },
    { $set: { expiresAt: new Date(Date.now() + KNOWN_NETWORK_MS) } },
    { upsert: true }
  ).catch((error) => console.error('Quota error:', safeError(error)));
};

/**
 * What an account's limits are counted by. Networks it was used from get a count of their own, so
 * a stranger using up the shared one can't lock the owner out.
 */
const accountSubject = async (email: string, ip?: string): Promise<string> => {
  const known = await UsageCount.exists({ _id: knownKey(email, ip), expiresAt: { $gt: new Date() } })
    .catch(() => null);
  return known ? `${email}|${network(ip)}` : email;
};

type EmailPurpose = 'signup' | 'verify' | 'reset' | 'change';

/** Per address and purpose, so asking for one kind of code never blocks another. */
export const emailLimits = async (
  purpose: EmailPurpose, to: string, ip?: string, userId?: string
): Promise<Limit[]> => {
  const subject = await accountSubject(to, ip);
  return [
    { name: 'mail-ip', subject: network(ip), max: 20, windowMs: HOUR },
    { name: 'mail-ip', subject: network(ip), max: 60, windowMs: DAY },
    ...(userId ? [{ name: 'mail-user', subject: userId, max: 10, windowMs: DAY }] : []),
    { name: `mail-${purpose}`, subject, max: 5, windowMs: HOUR },
    { name: `mail-${purpose}`, subject, max: 10, windowMs: DAY },
  ];
};

/** Refunded on success, so only wrong passwords add up. */
export const loginLimits = async (email: string, ip?: string): Promise<Limit[]> => [
  { name: 'login-ip', subject: network(ip), max: 100, windowMs: HOUR },
  { name: 'login', subject: await accountSubject(email, ip), max: 50, windowMs: HOUR },
];

export const passwordCheckLimits = (userId: string): Limit[] => [
  { name: 'password', subject: userId, max: 10, windowMs: HOUR },
];

/** Far above real use; stops one account from filling the database. */
export const writeLimits = (userId: string): Limit[] => [
  { name: 'write', subject: userId, max: 2000, windowMs: DAY },
];

export const householdLimits = (userId: string): Limit[] => [
  { name: 'household', subject: userId, max: 10, windowMs: DAY },
];

/** Each report sends an email to support. */
export const reportLimits = (userId: string): Limit[] => [
  { name: 'report', subject: userId, max: 10, windowMs: DAY },
];

export const photoLimits = (userId: string, householdId: string): Limit[] => [
  { name: 'photo-user', subject: userId, max: 20, windowMs: DAY },
  { name: 'photo-household', subject: householdId, max: 200 },
];
