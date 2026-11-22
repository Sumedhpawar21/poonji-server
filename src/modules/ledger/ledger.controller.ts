import type { Request, Response } from "express";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as ledgerService from "./ledger.service.js";
import type {
  AllocateGoalBody,
  CreateAccountBody,
  CreateBudgetBody,
  CreateGoalBody,
  PatchAccountBody,
  PatchBudgetBody,
  TransactionBody,
} from "./ledger.validation.js";

function userId(req: Request) {
  return (req as AuthedRequest).userId;
}

export async function getLedger(req: Request, res: Response) {
  const data = await ledgerService.getLedger(userId(req));
  return new SuccessResponse("Ledger loaded", data).send(res);
}

export async function createGoal(req: Request, res: Response) {
  const data = await ledgerService.createGoal(
    userId(req),
    req.body as CreateGoalBody,
  );
  return new SuccessResponse("Goal created", data).send(res);
}

export async function allocateToGoal(req: Request, res: Response) {
  const data = await ledgerService.allocateToGoal(
    userId(req),
    String(req.params.id),
    req.body as AllocateGoalBody,
  );
  return new SuccessResponse("Goal updated", data).send(res);
}

export async function toggleGoalPause(req: Request, res: Response) {
  const data = await ledgerService.toggleGoalPause(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Goal updated", data).send(res);
}

export async function deleteGoal(req: Request, res: Response) {
  const data = await ledgerService.deleteGoal(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Goal deleted", data).send(res);
}

export async function createTransaction(req: Request, res: Response) {
  const data = await ledgerService.createTransaction(
    userId(req),
    req.body as TransactionBody,
  );
  return new SuccessResponse("Transaction saved", data).send(res);
}

export async function updateTransaction(req: Request, res: Response) {
  const data = await ledgerService.updateTransaction(
    userId(req),
    String(req.params.id),
    req.body as TransactionBody,
  );
  return new SuccessResponse("Transaction updated", data).send(res);
}

export async function deleteTransaction(req: Request, res: Response) {
  const data = await ledgerService.deleteTransaction(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Transaction deleted", data).send(res);
}

export async function createAccount(req: Request, res: Response) {
  const data = await ledgerService.createAccount(
    userId(req),
    req.body as CreateAccountBody,
  );
  return new SuccessResponse("Account created", data).send(res);
}

export async function patchAccount(req: Request, res: Response) {
  const data = await ledgerService.patchAccount(
    userId(req),
    String(req.params.id),
    req.body as PatchAccountBody,
  );
  return new SuccessResponse("Account updated", data).send(res);
}

export async function createBudget(req: Request, res: Response) {
  const data = await ledgerService.createBudget(
    userId(req),
    req.body as CreateBudgetBody,
  );
  return new SuccessResponse("Budget created", data).send(res);
}

export async function patchBudget(req: Request, res: Response) {
  const data = await ledgerService.patchBudget(
    userId(req),
    String(req.params.id),
    req.body as PatchBudgetBody,
  );
  return new SuccessResponse("Budget updated", data).send(res);
}

export async function deleteBudget(req: Request, res: Response) {
  const data = await ledgerService.deleteBudget(
    userId(req),
    String(req.params.id),
  );
  return new SuccessResponse("Budget deleted", data).send(res);
}
