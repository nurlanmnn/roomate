import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { config } from '../config/env';
import { User } from '../models/User';
import { isSessionRevoked, sessionIdOf, SessionState } from '../utils/sessions';
import { takeQuota, writeLimits } from '../utils/quota';

export interface JWTPayload {
  userId: string;
  iat: number;
  sid?: string;
}

const SESSION_CACHE_TTL = 60000;
const SESSION_CACHE_MAX = 2000;
const sessionCache = new Map<string, { expiresAt: number; state: Promise<SessionState | null> }>();

export const invalidateSessionCache = (userId: string): void => {
  sessionCache.delete(userId);
};

const getSessionState = async (userId: string, fresh: boolean): Promise<SessionState | null> => {
  const cached = sessionCache.get(userId);
  if (!fresh && cached && cached.expiresAt > Date.now()) return cached.state;
  sessionCache.delete(userId);
  if (sessionCache.size >= SESSION_CACHE_MAX) {
    sessionCache.delete(sessionCache.keys().next().value!);
  }
  const entry = {
    expiresAt: Date.now() + SESSION_CACHE_TTL,
    state: User.findById(userId).select('sessionsValidAfter +endedSessions').lean<SessionState>().exec(),
  };
  sessionCache.set(userId, entry);
  try {
    return await entry.state;
  } catch (error) {
    if (sessionCache.get(userId) === entry) sessionCache.delete(userId);
    throw error;
  }
};

export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  let decoded: JWTPayload;
  let sid: string;
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'No token provided', code: 'SESSION_INVALID' });
      return;
    }
    decoded = jwt.verify(authHeader.substring(7), config.jwtSecret, { algorithms: ['HS256'] }) as JWTPayload;
    if (!decoded?.userId || !mongoose.Types.ObjectId.isValid(decoded.userId) ||
        !Number.isInteger(decoded.iat)) {
      throw new Error('Invalid session payload');
    }
    sid = sessionIdOf(authHeader.substring(7), decoded.sid);
  } catch {
    res.status(401).json({ error: 'Invalid or expired token', code: 'SESSION_INVALID' });
    return;
  }

  try {
    // Another server instance may have ended this session since it was cached here. Reading can lag
    // by a minute, but nothing may be changed with it.
    const user = await getSessionState(decoded.userId, req.method !== 'GET');
    if (!user || isSessionRevoked({ issuedAt: decoded.iat, sid }, user)) {
      res.status(401).json({ error: 'Invalid or expired token', code: 'SESSION_INVALID' });
      return;
    }
  } catch (error) {
    console.error('Session lookup failed:', error);
    res.status(503).json({ error: 'Service temporarily unavailable, please try again.' });
    return;
  }

  if (['POST', 'PUT', 'PATCH'].includes(req.method) && !(await takeQuota(writeLimits(decoded.userId))).ok) {
    res.status(429).json({ error: 'Too many requests, please try again later.' });
    return;
  }

  req.user = { userId: decoded.userId, tokenIssuedAt: decoded.iat, sessionId: sid };
  next();
};
