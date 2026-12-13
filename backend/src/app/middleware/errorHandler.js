import { isTransactionConflict } from '../utils/transactionErrors.js';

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
  const statusCode = transactionConflict ? 409 : prismaStatus ?? (Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status)
      ? error.status
      : 500);
  const isServerError = statusCode >= 500;
  if (isServerError) {
    console.error('Unhandled request error:', {
      name: typeof error.name === 'string' ? error.name : 'Error',
      code: typeof error.code === 'string' ? error.code : undefined,
      method: req.method,
      path: req.path,
    });
  }

  res.status(statusCode).json({
    status: 'error',
    message: isServerError && error.exposeMessage !== true
      ? 'An unexpected server error occurred'
      : transactionConflict
        ? 'A conflicting operation was processed; retry the request'
        : error.message,
    ...(!isServerError && error.details ? { details: error.details } : {}),
  });
}
