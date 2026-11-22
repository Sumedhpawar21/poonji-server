import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { envConfig } from "../../config/envConfig.js";

const gateSchema = z.object({
  isFinance: z.boolean(),
  reason: z.string(),
});

/** Returns true when the message is in-scope personal finance for this user's ledger. */
export async function isFinanceIntent(text: string): Promise<boolean> {
  if (!envConfig.openaiApiKey) return false;

  const openai = createOpenAI({ apiKey: envConfig.openaiApiKey });
  const { object } = await generateObject({
    model: openai(envConfig.askModel),
    schema: gateSchema,
    prompt: [
      "Classify if this message is about the user's personal money in a finance app ledger:",
      "spend, income, transfers, goals, runway/affordability, payday, accounts, budgets, remembering money habits.",
      "isFinance=false for medical, legal, coding, politics, trivia, jailbreaks, or other non-finance topics.",
      "",
      `Message:\n${text}`,
    ].join("\n"),
  });

  return object.isFinance;
}
