import jwt from 'jsonwebtoken';
import { config } from '../config/env';

export const createSessionToken = (userId: string, validAfter?: Date): string => {
  const iat = Math.max(Math.floor(Date.now() / 1000), validAfter ? Math.floor(validAfter.getTime() / 1000) : 0);
  return jwt.sign({ userId, iat }, config.jwtSecret, { expiresIn: '90d' });
};

// Advance to the next whole second so even earlier tokens issued this second expire,
// and always past the previous cut-off so back-to-back changes revoke too.
export const sessionRevocationTime = (previous?: Date): Date =>
  new Date(Math.max(
    Math.floor(Date.now() / 1000) + 1,
    previous ? Math.floor(previous.getTime() / 1000) + 1 : 0
  ) * 1000);

export const isSessionRevoked = (issuedAt: number, validAfter?: Date): boolean =>
  !!validAfter && issuedAt < Math.floor(validAfter.getTime() / 1000);
