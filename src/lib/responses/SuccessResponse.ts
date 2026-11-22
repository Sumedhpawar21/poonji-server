import type { Response } from "express";

export class SuccessResponse<T = unknown> {
  readonly success = true as const;

  constructor(
    public readonly message: string,
    public readonly data: T,
    public readonly statusCode = 200,
  ) {}

  send(res: Response) {
    return res.status(this.statusCode).json({
      success: this.success,
      message: this.message,
      data: this.data,
    });
  }
}
