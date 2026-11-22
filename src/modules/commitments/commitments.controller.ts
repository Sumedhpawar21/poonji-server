import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as commitmentsService from "./commitments.service.js";
import type {
  CreateCommitmentBody,
  PatchCommitmentBody,
} from "./commitments.validation.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function listCommitments(req: Request, res: Response) {
  const data = await commitmentsService.listCommitments(userId(req));
  return new SuccessResponse("Commitments loaded", { commitments: data }).send(
    res,
  );
}

export async function createCommitment(req: Request, res: Response) {
  const data = await commitmentsService.createCommitment(
    userId(req),
    req.body as CreateCommitmentBody,
  );
  return new SuccessResponse("Commitment created", { commitments: data }).send(
    res,
  );
}

export async function patchCommitment(req: Request, res: Response) {
  const data = await commitmentsService.patchCommitment(
    userId(req),
    String(req.params.id),
    req.body as PatchCommitmentBody,
  );
  return new SuccessResponse("Commitment updated", { commitments: data }).send(
    res,
  );
}

export async function deleteCommitment(req: Request, res: Response) {
  const data = await commitmentsService.deleteCommitment(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Commitment deleted", { commitments: data }).send(
    res,
  );
}

export async function markCommitmentPaid(req: Request, res: Response) {
  const data = await commitmentsService.markCommitmentPaid(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Commitment marked paid", data).send(res);
}
