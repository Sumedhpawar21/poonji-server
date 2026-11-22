import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors/AppError.js";
import { verifyAccessToken } from "../modules/auth/auth.utils.js";

export type AuthedRequest = Request & {
  userId: string;
  tokenJti: string;
};

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new AppError("Authentication required", 401);
    }

    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw new AppError("Authentication required", 401);
    }

    const session = await verifyAccessToken(token);
    (req as AuthedRequest).userId = session.userId;
    (req as AuthedRequest).tokenJti = session.jti;
    next();
  } catch (error) {
    next(error);
  }
}
