import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import {
  getNotice,
  listNotices,
  markAllNoticesRead,
  markNoticeRead,
  registerDeviceToken,
  testSend,
} from "./notifications.controller.js";
import {
  noticeIdSchema,
  registerDeviceTokenSchema,
  testSendSchema,
} from "./notifications.validation.js";

const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.post(
  "/device-token",
  validateRequest(registerDeviceTokenSchema),
  registerDeviceToken,
);
notificationsRouter.get("/notices", listNotices);
notificationsRouter.get(
  "/notices/:id",
  validateRequest(noticeIdSchema),
  getNotice,
);
notificationsRouter.post(
  "/notices/:id/read",
  validateRequest(noticeIdSchema),
  markNoticeRead,
);
notificationsRouter.post("/notices/read-all", markAllNoticesRead);
notificationsRouter.post(
  "/test-send",
  validateRequest(testSendSchema),
  testSend,
);

export default notificationsRouter;
