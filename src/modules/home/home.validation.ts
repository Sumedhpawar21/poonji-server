import { z } from "zod";

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const homeSummarySchema = z.object({
  query: z.object({
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  }),
});

export const quickLogSchema = z.object({
  body: z.object({
    text: z
      .string()
      .trim()
      .min(1, "Describe the spend or income.")
      .max(500),
  }),
});

export type QuickLogBody = z.infer<typeof quickLogSchema>["body"];
