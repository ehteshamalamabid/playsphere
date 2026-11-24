import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { HttpError } from './httpError.js';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new HttpError(500, 'JWT_SECRET must be configured with at least 32 characters');
  }
  return secret;
}

export function assertJwtConfiguration() {
  jwt.sign(
    { sub: 'configuration-check' },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: env.jwtExpiresIn },
  );
}

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: env.jwtExpiresIn },
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
}
