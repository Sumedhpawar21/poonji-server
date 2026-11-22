import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as settingsService from "./settings.service.js";
import type { PatchSettingsBody } from "./settings.validation.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function getSettings(req: Request, res: Response) {
  const data = await settingsService.getSettingsBundle(userId(req));
  return new SuccessResponse("Settings loaded", data).send(res);
}

export async function patchSettings(req: Request, res: Response) {
  const data = await settingsService.patchSettings(
    userId(req),
    req.body as PatchSettingsBody,
  );
  return new SuccessResponse("Settings updated", data).send(res);
}
