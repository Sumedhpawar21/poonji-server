import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import { getSettings, patchSettings } from "./settings.controller.js";
import { patchSettingsSchema } from "./settings.validation.js";

const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get("/", getSettings);
settingsRouter.patch("/", validateRequest(patchSettingsSchema), patchSettings);

export default settingsRouter;
