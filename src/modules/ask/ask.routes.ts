import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import {
  clearMessages,
  confirmDraft,
  createMessage,
  createMessageStream,
  listMessages,
} from "./ask.controller.js";
import {
  askMessageIdSchema,
  createAskMessageSchema,
} from "./ask.validation.js";

const askRouter = Router();

askRouter.use(requireAuth);

askRouter.get("/messages", listMessages);
askRouter.delete("/messages", clearMessages);
askRouter.post(
  "/messages",
  validateRequest(createAskMessageSchema),
  createMessage,
);
askRouter.post(
  "/messages/stream",
  validateRequest(createAskMessageSchema),
  createMessageStream,
);
askRouter.post(
  "/messages/:id/confirm-draft",
  validateRequest(askMessageIdSchema),
  confirmDraft,
);

export default askRouter;
