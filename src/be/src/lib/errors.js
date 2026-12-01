// Errors the API sends to the browser: { "error": "<code>" } with an HTTP status.
// The frontend translates the code (i18n "errors.<code>").

export class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (code) => new ApiError(400, code);
export const unauthorized = (code = 'not_signed_in') => new ApiError(401, code);
export const forbidden = (code = 'forbidden') => new ApiError(403, code);
export const notFound = (code) => new ApiError(404, code);
export const conflict = (code) => new ApiError(409, code);
export const tooMany = (code = 'too_many_attempts') => new ApiError(429, code);
