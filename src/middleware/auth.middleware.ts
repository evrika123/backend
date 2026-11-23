import { createHmac, timingSafeEqual } from 'crypto';
import { NextFunction, Request, Response } from 'express';

export type UserRole = 'STUDENT' | 'PROFESSOR' | 'ADMIN';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

interface TokenPayload extends AuthenticatedUser {
  exp: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const isUserRole = (role: unknown): role is UserRole =>
  role === 'STUDENT' || role === 'PROFESSOR' || role === 'ADMIN';

const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured.');
  }
  return secret;
};

const sign = (value: string): string =>
  createHmac('sha256', getJwtSecret()).update(value).digest('base64url');

export const createAuthToken = (user: AuthenticatedUser): string => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload: TokenPayload = {
    ...user,
    exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${header}.${encodedPayload}`;
  return `${signingInput}.${sign(signingInput)}`;
};

export const authenticateJwt = (req: Request, res: Response, next: NextFunction): void => {
  const authorization = req.header('Authorization');
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  const parts = token.split('.');

  if (parts.length !== 3) {
    res.status(401).json({ error: 'Autentificare necesară.' });
    return;
  }

  try {
    const signingInput = `${parts[0]}.${parts[1]}`;
    const expectedSignature = Buffer.from(sign(signingInput));
    const receivedSignature = Buffer.from(parts[2]);
    if (
      expectedSignature.length !== receivedSignature.length ||
      !timingSafeEqual(expectedSignature, receivedSignature)
    ) {
      res.status(401).json({ error: 'Token de autentificare invalid.' });
      return;
    }

    const header: unknown = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (
      !header ||
      typeof header !== 'object' ||
      !('alg' in header) ||
      header.alg !== 'HS256' ||
      !payload ||
      typeof payload !== 'object' ||
      !('id' in payload) ||
      typeof payload.id !== 'string' ||
      !('email' in payload) ||
      typeof payload.email !== 'string' ||
      !('role' in payload) ||
      !isUserRole(payload.role) ||
      !('exp' in payload) ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      res.status(401).json({ error: 'Token de autentificare invalid sau expirat.' });
      return;
    }

    req.user = { id: payload.id, email: payload.email, role: payload.role };
    next();
  } catch {
    res.status(401).json({ error: 'Token de autentificare invalid.' });
  }
};

export const authorizeRoles = (...roles: UserRole[]) =>
  (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Autentificare necesară.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Nu ai permisiunea necesară.' });
      return;
    }
    next();
  };
