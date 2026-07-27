export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export const Errors = {
  badRequest: (msg: string, code = "BAD_REQUEST") => new AppError(400, code, msg),
  unauthorized: (msg = "Unauthorized", code = "UNAUTHORIZED") => new AppError(401, code, msg),
  forbidden: (msg = "Forbidden", code = "FORBIDDEN") => new AppError(403, code, msg),
  notFound: (msg = "Not found", code = "NOT_FOUND") => new AppError(404, code, msg),
  conflict: (msg: string, code = "CONFLICT") => new AppError(409, code, msg),
  unprocessable: (msg: string, code = "UNPROCESSABLE") => new AppError(422, code, msg),
};
