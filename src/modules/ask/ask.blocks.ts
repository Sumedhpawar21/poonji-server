import { z } from "zod";

export const askBlockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string(),
  }),
  z.object({
    type: z.literal("bullets"),
    items: z.array(z.string()).min(1),
  }),
  z.object({
    type: z.literal("table"),
    headers: z.array(z.string()).min(1),
    rows: z.array(z.array(z.string())),
  }),
  z.object({
    type: z.literal("runway"),
    headline: z.string(),
    flexible: z.number(),
    purchase: z.number(),
    remaining: z.number(),
    notes: z.array(z.string()).default([]),
  }),
  z.object({
    type: z.literal("draft"),
    title: z.string(),
    amount: z.number().positive(),
    category: z.string(),
    accountId: z.string().uuid(),
    paymentMethod: z
      .enum(["upi", "cash", "card", "netbanking", "wallet", "other"])
      .default("upi"),
  }),
]);

export const askReplySchema = z.object({
  blocks: z.array(askBlockSchema).min(1).max(8),
  plainText: z.string().min(1),
});

export type AskBlock = z.infer<typeof askBlockSchema>;
export type AskReply = z.infer<typeof askReplySchema>;

export function parseAskReply(raw: string): AskReply | null {
  const trimmed = raw.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;
  try {
    const parsed = JSON.parse(jsonMatch[0]);
    const result = askReplySchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function fallbackReply(text: string): AskReply {
  const plain = text.trim() || "I could not form a reply. Try asking about your ledger.";
  return {
    plainText: plain,
    blocks: [{ type: "text", text: plain }],
  };
}

export const REFUSAL_REPLY: AskReply = {
  plainText:
    "I only help with your Poonji money — spend, income, goals, runway, and accounts. Ask me something about your ledger.",
  blocks: [
    {
      type: "text",
      text: "I only help with your Poonji money — spend, income, goals, runway, and accounts. Ask me something about your ledger.",
    },
  ],
};
