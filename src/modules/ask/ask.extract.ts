import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { envConfig } from "../../config/envConfig.js";
import {
  searchMemoriesByPrompt,
  upsertMemories,
  type MemoryKind,
} from "../../lib/memory/qdrant.store.js";

const extractSchema = z.object({
  memories: z
    .array(
      z.object({
        text: z.string().min(1).max(400),
        kind: z.enum([
          "preference",
          "constraint",
          "rhythm",
          "goal_context",
          "account_context",
          "fact",
        ]),
        shouldStore: z.boolean(),
      }),
    )
    .max(3),
});

export async function extractAndStoreMemories(input: {
  userId: string;
  latestUserText: string;
  recentTurns: string[];
}) {
  if (!envConfig.openaiApiKey) return;

  const openai = createOpenAI({ apiKey: envConfig.openaiApiKey });
  const { object } = await generateObject({
    model: openai(envConfig.askModel),
    schema: extractSchema,
    prompt: [
      "Extract up to 3 durable PERSONAL FINANCE memories from this user turn.",
      "Only money habits, payday rhythm, goals, accounts, constraints, preferences.",
      "Skip greetings, one-off amounts already in the ledger, and non-finance content.",
      "Set shouldStore=false for duplicates or weak items.",
      "",
      `Recent turns:\n${input.recentTurns.slice(-4).join("\n") || "(none)"}`,
      "",
      `Latest user message:\n${input.latestUserText}`,
    ].join("\n"),
  });

  const candidates = object.memories.filter((m) => m.shouldStore && m.text.trim());
  const toStore: { text: string; kind: MemoryKind; source: string }[] = [];

  for (const item of candidates) {
    const near = await searchMemoriesByPrompt(input.userId, item.text, 2);
    const duplicate = near.some(
      (hit) =>
        hit.text.toLowerCase().includes(item.text.toLowerCase().slice(0, 40)) ||
        item.text.toLowerCase().includes(hit.text.toLowerCase().slice(0, 40)),
    );
    if (duplicate) continue;
    toStore.push({
      text: item.text.trim(),
      kind: item.kind as MemoryKind,
      source: "extract",
    });
  }

  await upsertMemories(input.userId, toStore);
}
