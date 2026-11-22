import { z } from "zod";

const txKindSchema = z.enum(["expense", "income", "transfer"]);
const paymentMethodSchema = z.enum([
  "upi",
  "cash",
  "card",
  "netbanking",
  "wallet",
  "other",
]);

export const transactionBodySchema = z.object({
  kind: txKindSchema,
  amount: z.number().positive("Enter an amount greater than zero."),
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(120),
  icon: z.string().trim().min(1).max(64),
  paymentMethod: paymentMethodSchema.default("upi"),
  accountId: z.string().uuid(),
  toAccountId: z.string().uuid().optional(),
  note: z.string().trim().max(500).optional(),
  occurredOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "occurredOn must be YYYY-MM-DD"),
  dateLabel: z.string().trim().min(1).max(80),
  group: z.string().trim().min(1).max(120),
  backdated: z.boolean().optional(),
});

export const createTransactionSchema = z.object({
  body: transactionBodySchema.superRefine((body, ctx) => {
    if (body.kind === "transfer") {
      if (!body.toAccountId) {
        ctx.addIssue({
          code: "custom",
          message: "Choose two different accounts.",
          path: ["toAccountId"],
        });
      } else if (body.toAccountId === body.accountId) {
        ctx.addIssue({
          code: "custom",
          message: "Choose two different accounts.",
          path: ["toAccountId"],
        });
      }
    }
  }),
});

export const updateTransactionSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  body: transactionBodySchema.superRefine((body, ctx) => {
    if (body.kind === "transfer") {
      if (!body.toAccountId) {
        ctx.addIssue({
          code: "custom",
          message: "Choose two different accounts.",
          path: ["toAccountId"],
        });
      } else if (body.toAccountId === body.accountId) {
        ctx.addIssue({
          code: "custom",
          message: "Choose two different accounts.",
          path: ["toAccountId"],
        });
      }
    }
  }),
});

export const transactionIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

export const createAccountSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Name this account.").max(120),
    opening: z.number().min(0, "Opening balance cannot be negative."),
    role: z.string().trim().max(80).optional(),
    detail: z.string().trim().max(160).optional(),
    icon: z.string().trim().max(64).optional(),
  }),
});

export const accountIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

export const patchAccountSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  body: z.discriminatedUnion("action", [
    z.object({ action: z.literal("restore") }),
    z.object({ action: z.literal("adjust_opening") }),
    z.object({ action: z.literal("sync_balance") }),
  ]),
});

export const createGoalSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, "Name the goal.").max(120),
    target: z.number().positive("Set a target greater than zero."),
    icon: z.string().trim().max(64).optional(),
    subtitle: z.string().trim().max(160).optional(),
    heldIn: z.string().trim().max(160).optional(),
    cadence: z.string().trim().max(160).optional(),
    finish: z.string().trim().max(80).optional(),
  }),
});

export const goalIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

export const allocateGoalSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  body: z.object({
    amount: z.number().positive("Choose an amount to earmark."),
  }),
});

export const createBudgetSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, "Name the budget.").max(120),
    limit: z.number().positive("Set a limit greater than zero."),
    categoryKey: z.string().trim().max(40).optional(),
    icon: z.string().trim().max(64).optional(),
    note: z.string().trim().max(160).optional(),
  }),
});

export const budgetIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

export const patchBudgetSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
  body: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    limit: z.number().positive().optional(),
    icon: z.string().trim().max(64).optional(),
    note: z.string().trim().max(160).nullable().optional(),
  }),
});

export type TransactionBody = z.infer<typeof transactionBodySchema>;
export type CreateAccountBody = z.infer<typeof createAccountSchema>["body"];
export type PatchAccountBody = z.infer<typeof patchAccountSchema>["body"];
export type CreateGoalBody = z.infer<typeof createGoalSchema>["body"];
export type AllocateGoalBody = z.infer<typeof allocateGoalSchema>["body"];
export type CreateBudgetBody = z.infer<typeof createBudgetSchema>["body"];
export type PatchBudgetBody = z.infer<typeof patchBudgetSchema>["body"];
