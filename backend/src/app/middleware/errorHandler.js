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

  const statusCode = Number.isInteger(error.statusCode)
    ? error.statusCode
    : Number.isInteger(error.status)
      ? error.status
      : 500;
  const isServerError = statusCode >= 500;

  res.status(statusCode).json({
    status: 'error',
    message: isServerError ? 'An unexpected server error occurred' : error.message,
    ...(error.details ? { details: error.details } : {}),
  });
}
