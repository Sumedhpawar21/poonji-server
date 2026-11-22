import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/errors/AppError.js";
import { ErrorResponse } from "../lib/responses/ErrorResponse.js";
import logger from "../config/logger.js";
import { envConfig } from "../config/envConfig.js";

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction) {
  next(new AppError("Route not found", 404));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
) {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(err.message, { errors: err.errors, stack: err.stack });
    } else {
      logger.warn(err.message, { statusCode: err.statusCode, errors: err.errors });
    }

    return new ErrorResponse(err.message, err.statusCode, err.errors).send(res);
  }

  if (err instanceof ZodError) {
    const errors = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));

    return new ErrorResponse("Validation failed", 400, errors).send(res);
  }

  logger.error("Unhandled error", {
    error: err instanceof Error ? err.message : err,
    stack: err instanceof Error ? err.stack : undefined,
  });

  const message =
    envConfig.nodeEnv === "production"
      ? "Internal server error"
      : err instanceof Error
        ? err.message
        : "Internal server error";

  return new ErrorResponse(message, 500).send(res);
}
