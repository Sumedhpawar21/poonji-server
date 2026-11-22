import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import {
  allocateToGoal,
  createAccount,
  createBudget,
  createGoal,
  createTransaction,
  deleteBudget,
  deleteGoal,
  deleteTransaction,
  getLedger,
  patchAccount,
  patchBudget,
  toggleGoalPause,
  updateTransaction,
} from "./ledger.controller.js";
import {
  allocateGoalSchema,
  budgetIdSchema,
  createAccountSchema,
  createBudgetSchema,
  createGoalSchema,
  createTransactionSchema,
  goalIdSchema,
  patchAccountSchema,
  patchBudgetSchema,
  transactionIdSchema,
  updateTransactionSchema,
} from "./ledger.validation.js";

const ledgerRouter = Router();

ledgerRouter.use(requireAuth);

ledgerRouter.get("/", getLedger);

ledgerRouter.post(
  "/transactions",
  validateRequest(createTransactionSchema),
  createTransaction,
);
ledgerRouter.patch(
  "/transactions/:id",
  validateRequest(updateTransactionSchema),
  updateTransaction,
);
ledgerRouter.delete(
  "/transactions/:id",
  validateRequest(transactionIdSchema),
  deleteTransaction,
);

ledgerRouter.post(
  "/accounts",
  validateRequest(createAccountSchema),
  createAccount,
);
ledgerRouter.patch(
  "/accounts/:id",
  validateRequest(patchAccountSchema),
  patchAccount,
);

ledgerRouter.post("/goals", validateRequest(createGoalSchema), createGoal);
ledgerRouter.post(
  "/goals/:id/allocate",
  validateRequest(allocateGoalSchema),
  allocateToGoal,
);
ledgerRouter.post(
  "/goals/:id/toggle-pause",
  validateRequest(goalIdSchema),
  toggleGoalPause,
);
ledgerRouter.delete(
  "/goals/:id",
  validateRequest(goalIdSchema),
  deleteGoal,
);

ledgerRouter.post(
  "/budgets",
  validateRequest(createBudgetSchema),
  createBudget,
);
ledgerRouter.patch(
  "/budgets/:id",
  validateRequest(patchBudgetSchema),
  patchBudget,
);
ledgerRouter.delete(
  "/budgets/:id",
  validateRequest(budgetIdSchema),
  deleteBudget,
);

export default ledgerRouter;
