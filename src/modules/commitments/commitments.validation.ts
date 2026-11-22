import { z } from "zod";

export const createCommitmentSchema = z.object({
  body: z
    .object({
      title: z.string().min(1).max(120),
      detail: z.string().max(240).optional(),
      amount: z.number().positive().max(1_000_000_000),
      icon: z.string().min(1).max(40).optional(),
      categoryKey: z.string().min(1).max(40).optional(),
      recurrence: z.enum(["monthly", "weekly"]).default("monthly"),
      monthlyDay: z.number().int().min(1).max(28).optional(),
      weeklyDow: z.number().int().min(0).max(6).optional(),
      remindAtLocal: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .optional(),
      accountId: z.string().uuid().optional(),
    })
    .superRefine((body, ctx) => {
      if (body.recurrence === "monthly" && body.monthlyDay == null) {
        ctx.addIssue({
          code: "custom",
          message: "monthlyDay required for monthly recurrence",
          path: ["monthlyDay"],
        });
      }
      if (body.recurrence === "weekly" && body.weeklyDow == null) {
        ctx.addIssue({
          code: "custom",
          message: "weeklyDow required for weekly recurrence",
          path: ["weeklyDow"],
        });
      }
    }),
});

export const patchCommitmentSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().min(1).max(120).optional(),
    detail: z.string().max(240).optional(),
    amount: z.number().positive().max(1_000_000_000).optional(),
    icon: z.string().min(1).max(40).optional(),
    status: z.enum(["active", "paused"]).optional(),
    remindAtLocal: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    monthlyDay: z.number().int().min(1).max(28).optional(),
    weeklyDow: z.number().int().min(0).max(6).optional(),
  }),
});

export const commitmentIdSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
});

export type CreateCommitmentBody = z.infer<typeof createCommitmentSchema>["body"];
export type PatchCommitmentBody = z.infer<typeof patchCommitmentSchema>["body"];
