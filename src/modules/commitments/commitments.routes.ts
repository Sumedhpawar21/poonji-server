import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import {
  createCommitment,
  deleteCommitment,
  listCommitments,
  markCommitmentPaid,
  patchCommitment,
} from "./commitments.controller.js";
import {
  commitmentIdSchema,
  createCommitmentSchema,
  patchCommitmentSchema,
} from "./commitments.validation.js";

const commitmentsRouter = Router();

commitmentsRouter.use(requireAuth);

commitmentsRouter.get("/", listCommitments);
commitmentsRouter.post(
  "/",
  validateRequest(createCommitmentSchema),
  createCommitment,
);
commitmentsRouter.patch(
  "/:id",
  validateRequest(patchCommitmentSchema),
  patchCommitment,
);
commitmentsRouter.delete(
  "/:id",
  validateRequest(commitmentIdSchema),
  deleteCommitment,
);
commitmentsRouter.post(
  "/:id/paid",
  validateRequest(commitmentIdSchema),
  markCommitmentPaid,
);

export default commitmentsRouter;
