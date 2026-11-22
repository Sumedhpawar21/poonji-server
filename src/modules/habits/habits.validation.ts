import { z } from "zod";

export const habitIdSchema = z.object({
  params: z.object({ id: z.string().uuid() }),
});

export const createHabitSchema = z.object({
  body: z.object({
    label: z.string().min(1).max(120),
    typicalAmount: z.number().positive().max(1_000_000),
    amountSlop: z.number().min(0).max(500).optional(),
    categoryKey: z.string().min(1).max(40).optional(),
    icon: z.string().min(1).max(40).optional(),
    dowMask: z.number().int().min(1).max(127).optional(),
    localStart: z.string().regex(/^\d{2}:\d{2}$/),
    localEnd: z.string().regex(/^\d{2}:\d{2}$/),
    enabled: z.boolean().optional(),
  }),
});

export type CreateHabitBody = z.infer<typeof createHabitSchema>["body"];
