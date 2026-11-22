import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import { getSummary, quickLog } from "./home.controller.js";
import { homeSummarySchema, quickLogSchema } from "./home.validation.js";

const homeRouter = Router();

homeRouter.use(requireAuth);

homeRouter.get("/summary", validateRequest(homeSummarySchema), getSummary);
homeRouter.post("/quick-log", validateRequest(quickLogSchema), quickLog);

export default homeRouter;
