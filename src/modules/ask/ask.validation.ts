import { z } from "zod";

export const createAskMessageSchema = z.object({
  body: z.object({
    text: z.string().trim().min(1, "Ask a question or describe a spend.").max(4000),
  }),
});

export const askMessageIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

export type CreateAskMessageBody = z.infer<typeof createAskMessageSchema>["body"];
