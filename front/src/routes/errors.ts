export type RouterErrorCode =
  | "BAD_REQUEST"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "MODULE_LOAD"
  | "RENDER"
  | "REDIRECT_LIMIT"
  | "ABORTED"
  | "MIDDLEWARE_TIMEOUT";

export class RouterError extends Error {
  constructor(
    public readonly code: RouterErrorCode,
    message: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = "RouterError";
  }
}

export function toRouterError(
  error: unknown,
  fallbackCode: RouterErrorCode = "RENDER"
): RouterError {
  return error instanceof RouterError
    ? error
    : new RouterError(fallbackCode, error instanceof Error ? error.message : String(error), error);
}
