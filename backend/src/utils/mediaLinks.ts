import crypto from 'crypto';

export const USER_SUMMARY_SELECT = 'name email avatarVersion';
const IMAGE_DATA_URL = /^data:image\/(jpeg|jpg|png|webp|gif|heic|heif);base64,([A-Za-z0-9+/]+={0,2})$/i;

export const avatarVersion = (dataUrl: string): string =>
  crypto.createHash('sha256').update(dataUrl).digest('hex').slice(0, 16);

export const parseImageDataUrl = (value: string) => {
  const match = IMAGE_DATA_URL.exec(value);
  if (!match || match[2].length % 4 !== 0) return null;
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length) return null;
  return { format: match[1].toLowerCase(), bytes };
};

export const mediaSignature = (secret: string, value: string): string => {
  const key = crypto.createHmac('sha256', secret).update('media-links-v1').digest();
  return crypto.createHmac('sha256', key).update(value).digest('hex');
};

export const verifyMediaSignature = (secret: string, value: string, signature: string): boolean => {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(mediaSignature(secret, value), 'hex');
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
};

export const proofExpiry = (now = Date.now()): number =>
  (Math.floor(now / 86400000) + 2) * 86400;

export const proofUrl = (origin: string, secret: string, id: string, now = Date.now()): string => {
  const exp = proofExpiry(now);
  return `${origin}/media/proofs/${id}/${exp}/${mediaSignature(secret, `proof:${id}:${exp}`)}`;
};

/** Walk serialized JSON so lean docs, Mongoose docs and hand-built mappers agree. */
export const transformMediaJson = (value: unknown, origin: string, secret: string, viewerId?: string): unknown => {
  if (Array.isArray(value)) {
    value.forEach((item) => transformMediaJson(item, origin, secret, viewerId));
  } else if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const id = typeof obj._id === 'string' ? obj._id : '';
    const version = typeof obj.avatarVersion === 'string' ? obj.avatarVersion : '';
    if (/^[a-f0-9]{24}$/i.test(id) && /^[a-f0-9]{16}$/.test(version)) {
      obj.avatarUrl = `${origin}/media/avatars/${id}/${version}/${mediaSignature(secret, `avatar:${id}:${version}`)}`;
    } else if (typeof obj.avatarUrl === 'string' && !/^https?:\/\//i.test(obj.avatarUrl)) {
      delete obj.avatarUrl;
    }
    delete obj.avatarVersion;
    delete obj.pushDevices;
    // Who else muted the household is private; the app only needs the viewer's own entry.
    if (Array.isArray(obj.notificationMutedBy)) {
      obj.notificationMutedBy = obj.notificationMutedBy.filter((userId) => userId === viewerId);
    }
    // Proof links are added explicitly after querying only their presence.
    if (typeof obj.proofImageUrl === 'string' && !/^https?:\/\//i.test(obj.proofImageUrl)) {
      delete obj.proofImageUrl;
    }
    Object.values(obj).forEach((item) => transformMediaJson(item, origin, secret, viewerId));
  }
  return value;
};
