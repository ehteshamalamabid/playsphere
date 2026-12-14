import { randomUUID } from 'node:crypto';
import { isTransactionConflict } from '../utils/transactionErrors.js';

function safeLogText(value) {
  if (typeof value !== 'string') return undefined;
  return value
    .replace(/(?:postgres(?:ql)?|https?):\/\/[^\s"'<>]+/gi, '[redacted-url]')
    .replace(
      /\b(password|pass|token|secret|authorization|database_url|direct_url)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '$1=[redacted]',
    )
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted-email]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[redacted-number]')
    .replace(/\b\d+\.\d{2}\b/g, '[redacted-amount]')
    .replace(/(['"])[^'"]{2,}\1/g, '[redacted-value]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 500);
}

function safeIdentifier(value) {
  return typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(value)
    ? value
    : undefined;
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    status: 'error',
    message: `Route ${req.method} ${req.originalUrl} was not found`,
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const prismaStatus = {
    P2002: 409,
    P2003: 409,
    P2025: 404,
  }[error.code];
  const transactionConflict = isTransactionConflict(error);
  const isDatabaseError = (
    typeof error.code === 'string' &&
    (/^P\d{4}$/.test(error.code) || /^[A-Z0-9]{5}$/.test(error.code))
  ) || (typeof error.name === 'string' && error.name.startsWith('PrismaClient'));
  const statusCode = transactionConflict ? 409 : prismaStatus ?? (Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status)
      ? error.status
      : 500);
  const isServerError = statusCode >= 500;
  if (isServerError || isDatabaseError) {
    const requestId = safeLogText(req.id) || randomUUID();
    if (!req.id) res.setHeader?.('X-Request-ID', requestId);
    console.error('Unhandled request error:', {
      name: safeIdentifier(error.name) || 'Error',
      code: typeof error.code === 'string' && /^[A-Z0-9]{4,8}$/.test(error.code)
        ? error.code
        : undefined,
      metaError: safeLogText(error.meta?.error),
      modelName: safeIdentifier(error.meta?.modelName),
      method: req.method,
      path: req.path,
      requestId,
    });
  }

  res.status(statusCode).json({
    status: 'error',
    message: isServerError && error.exposeMessage !== true
      ? 'An unexpected server error occurred'
      : transactionConflict
        ? 'A conflicting operation was processed; retry the request'
        : isDatabaseError
          ? 'A database operation could not be completed'
          : error.message,
    ...(!isServerError && error.details ? { details: error.details } : {}),
  });
}
