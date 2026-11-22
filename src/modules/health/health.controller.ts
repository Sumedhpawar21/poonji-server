import type { Request, Response } from "express";
import { getHealthStatus } from "./health.service.js";

export async function healthCheck(_req: Request, res: Response) {
  const status = await getHealthStatus();
  res.status(status.status === "ok" ? 200 : 503).json(status);
}
