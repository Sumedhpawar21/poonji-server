export class AppError extends Error {
  readonly isOperational = true;

  constructor(
    public readonly message: string,
    public readonly statusCode = 500,
    public readonly errors?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
