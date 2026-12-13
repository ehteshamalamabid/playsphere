export class HttpError extends Error {
  constructor(statusCode, message, details, { exposeMessage = false } = {}) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.details = details;
    this.exposeMessage = exposeMessage;
  }
}
