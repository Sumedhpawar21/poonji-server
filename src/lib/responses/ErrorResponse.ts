import type { Response } from "express";

export class ErrorResponse {
  readonly success = false as const;

  constructor(
    public readonly message: string,
    public readonly statusCode = 500,
    public readonly errors?: unknown,
  ) {}

  send(res: Response) {
    return res.status(this.statusCode).json({
      success: this.success,
      message: this.message,
      ...(this.errors !== undefined ? { errors: this.errors } : {}),
    });
  }
}
