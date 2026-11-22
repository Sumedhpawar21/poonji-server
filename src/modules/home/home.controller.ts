import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as homeService from "./home.service.js";
import type { QuickLogBody } from "./home.validation.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function getSummary(req: Request, res: Response) {
  const from =
    typeof req.query.from === "string" ? req.query.from : undefined;
  const to = typeof req.query.to === "string" ? req.query.to : undefined;
  const data = await homeService.getHomeSummary(userId(req), { from, to });
  return new SuccessResponse("Home summary loaded", data).send(res);
}

export async function quickLog(req: Request, res: Response) {
  const body = req.body as QuickLogBody;
  const data = await homeService.quickLog(userId(req), body.text);
  return new SuccessResponse(data.message, data).send(res);
}
