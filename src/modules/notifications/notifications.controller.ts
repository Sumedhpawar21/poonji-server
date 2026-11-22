import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as notificationsService from "./notifications.service.js";
import type {
  RegisterDeviceTokenBody,
  TestSendBody,
} from "./notifications.validation.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function registerDeviceToken(req: Request, res: Response) {
  const data = await notificationsService.registerDeviceToken(
    userId(req),
    req.body as RegisterDeviceTokenBody,
  );
  return new SuccessResponse("Device token saved", data).send(res);
}

export async function listNotices(req: Request, res: Response) {
  const data = await notificationsService.listNotices(userId(req));
  return new SuccessResponse("Notices loaded", { notices: data }).send(res);
}

export async function markNoticeRead(req: Request, res: Response) {
  const data = await notificationsService.markNoticeRead(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Notice marked read", { notices: data }).send(res);
}

export async function markAllNoticesRead(req: Request, res: Response) {
  const data = await notificationsService.markAllNoticesRead(userId(req));
  return new SuccessResponse("All notices marked read", { notices: data }).send(
    res,
  );
}

export async function testSend(req: Request, res: Response) {
  const data = await notificationsService.testSend(
    userId(req),
    (req.body ?? {}) as TestSendBody,
  );
  return new SuccessResponse("Test notification queued", data).send(res);
}

export async function getNotice(req: Request, res: Response) {
  const data = await notificationsService.getNoticeForUser(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Notice loaded", data).send(res);
}
