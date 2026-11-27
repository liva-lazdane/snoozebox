/**
 * Errors from the API always look like this, so pages can show a fitting message:
 *   err.code = 'phone_invalid' | 'code_invalid' | 'code_expired' | 'too_many_attempts' | 'network' | …
 */
export class ApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
