import { randomUUID } from 'node:crypto';

const requestIdPattern = /^[A-Za-z0-9._-]{1,128}$/;

export function requestId(req, res, next) {
  const providedId = req.get('x-request-id');
  const id = typeof providedId === 'string' && requestIdPattern.test(providedId)
    ? providedId
    : randomUUID();
  req.id = id;
  res.setHeader('X-Request-ID', id);
  next();
}
