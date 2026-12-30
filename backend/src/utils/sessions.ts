import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env';

/** Logins remembered as ended; more than anyone logs out of in 90 days. */
const MAX_ENDED_SESSIONS = 1000;

/** One login on one phone. A renewed token keeps it, so logging out ends every token of that login. */
export const createSessionToken = (
  userId: string,
  validAfter?: Date,
  sid: string = crypto.randomUUID()
): string => {
  const iat = Math.max(Math.floor(Date.now() / 1000), validAfter ? Math.floor(validAfter.getTime() / 1000) : 0);
  return jwt.sign({ userId, iat, sid }, config.jwtSecret, { expiresIn: '90d' });
};

// Advance to the next whole second so even earlier tokens issued this second expire,
// and always past the previous cut-off so back-to-back changes revoke too.
export const sessionRevocationTime = (previous?: Date): Date =>
  new Date(Math.max(
    Math.floor(Date.now() / 1000) + 1,
    previous ? Math.floor(previous.getTime() / 1000) + 1 : 0
  ) * 1000);

/** Tokens from before logins had an id are named after themselves. */
export const sessionIdOf = (token: string, sid?: unknown): string =>
  typeof sid === 'string' && sid
    ? sid
    : crypto.createHash('sha256').update(token).digest('base64url');

export interface SessionState {
  sessionsValidAfter?: Date;
  endedSessions?: string[];
}

export const isSessionRevoked = (session: { issuedAt: number; sid: string }, state: SessionState): boolean =>
  (!!state.sessionsValidAfter && session.issuedAt < Math.floor(state.sessionsValidAfter.getTime() / 1000)) ||
  !!state.endedSessions?.includes(session.sid);

export const endSessionUpdate = (sid: string) => ({
  $push: { endedSessions: { $each: [sid], $slice: -MAX_ENDED_SESSIONS } },
});
