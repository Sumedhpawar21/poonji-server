import { createOpenAI } from "@ai-sdk/openai";
import { generateText, stepCountIs, streamText } from "ai";
import { envConfig } from "../../config/envConfig.js";
import { AppError } from "../../lib/errors/AppError.js";
import { searchMemoriesByPrompt } from "../../lib/memory/qdrant.store.js";
import * as authService from "../auth/auth.service.js";
import * as ledgerService from "../ledger/ledger.service.js";
import * as settingsService from "../settings/settings.service.js";
import {
  REFUSAL_REPLY,
  fallbackReply,
  parseAskReply,
  type AskReply,
} from "./ask.blocks.js";
import { extractAndStoreMemories } from "./ask.extract.js";
import { isFinanceIntent } from "./ask.gate.js";
import { buildAskTools } from "./ask.tools.js";
import {
  insertAskMessage,
  listAskMessages,
  type PublicAskMessage,
} from "./ask.utils.js";
import { buildSystemPrompt } from "./prompts/loadPrompts.js";

function requireAskReady() {
  if (!envConfig.openaiApiKey) {
    throw new AppError("Companion unavailable. Add OPENAI_API_KEY.", 503);
  }
}

async function assembleContext(userId: string, prompt: string) {
  const [user, settingsBundle, activity, memories] = await Promise.all([
    authService.getMe(userId),
    settingsService.getSettingsBundle(userId),
    ledgerService.getLedger(userId),
    searchMemoriesByPrompt(userId, prompt, 6),
  ]);

  const liquid = activity.accounts
    .filter((a) => !a.archived)
    .reduce((s, a) => s + a.balance, 0);
  const earmarked = activity.goals.reduce((s, g) => s + g.saved, 0);
  const flexible = Math.round((liquid - earmarked) * 100) / 100;

  const userContext = [
    `name: ${user.name ?? "there"}`,
    `payday: ${settingsBundle.settings.payday}th`,
    `currency: ${settingsBundle.settings.currency}`,
    `accounts: ${activity.accounts.filter((a) => !a.archived).length}`,
    `goals: ${activity.goals.length}`,
    `flexible_cash_hint: ${flexible} (verify with tools)`,
  ].join("\n");

  const retrievedMemories =
    memories.length === 0
      ? "(none)"
      : memories.map((m, i) => `${i + 1}. [${m.kind}] ${m.text}`).join("\n");

  return {
    system: buildSystemPrompt({ userContext, retrievedMemories }),
    settings: settingsBundle.settings,
    activity,
  };
}

async function recentTurnLines(userId: string) {
  const history = await listAskMessages(userId, 10);
  return history.map((m) => `${m.role}: ${m.text}`);
}

export async function getHistory(userId: string) {
  return listAskMessages(userId, 100);
}

export async function clearHistory(userId: string) {
  const { clearAskMessages } = await import("./ask.utils.js");
  await clearAskMessages(userId);
  return [];
}

export type AskTurnResult = {
  userMessage: PublicAskMessage;
  assistantMessage: PublicAskMessage;
  reply: AskReply;
};

async function persistAssistant(
  userId: string,
  reply: AskReply,
): Promise<PublicAskMessage> {
  return insertAskMessage({
    userId,
    role: "assistant",
    text: reply.plainText,
    blocks: reply.blocks,
  });
}

/** Non-streaming turn (also used after stream completes on server). */
export async function runAskTurn(
  userId: string,
  text: string,
): Promise<AskTurnResult> {
  requireAskReady();
  const trimmed = text.trim();
  if (!trimmed) throw new AppError("Ask a question or describe a spend.", 400);

  const userMessage = await insertAskMessage({
    userId,
    role: "user",
    text: trimmed,
  });

  const recent = await recentTurnLines(userId);
  void extractAndStoreMemories({
    userId,
    latestUserText: trimmed,
    recentTurns: recent,
  }).catch(() => undefined);

  const finance = await isFinanceIntent(trimmed);
  if (!finance) {
    const assistantMessage = await persistAssistant(userId, REFUSAL_REPLY);
    return { userMessage, assistantMessage, reply: REFUSAL_REPLY };
  }

  const { system } = await assembleContext(userId, trimmed);
  const openai = createOpenAI({ apiKey: envConfig.openaiApiKey });
  const tools = buildAskTools(userId);

  const result = await generateText({
    model: openai(envConfig.askModel),
    system,
    prompt: trimmed,
    tools,
    stopWhen: stepCountIs(6),
  });

  const reply = parseAskReply(result.text) ?? fallbackReply(result.text);
  const assistantMessage = await persistAssistant(userId, reply);
  return { userMessage, assistantMessage, reply };
}

export type AskStreamHandlers = {
  onToken: (text: string) => void;
  onStatus: (status: string) => void;
};

/**
 * Streaming turn: emits tokens while the model writes the final JSON/text,
 * then returns the persisted messages + parsed blocks for a `done` event.
 */
export async function runAskTurnStreaming(
  userId: string,
  text: string,
  handlers: AskStreamHandlers,
): Promise<AskTurnResult> {
  requireAskReady();
  const trimmed = text.trim();
  if (!trimmed) throw new AppError("Ask a question or describe a spend.", 400);

  handlers.onStatus("saving");
  const userMessage = await insertAskMessage({
    userId,
    role: "user",
    text: trimmed,
  });

  const recent = await recentTurnLines(userId);
  handlers.onStatus("remembering");
  void extractAndStoreMemories({
    userId,
    latestUserText: trimmed,
    recentTurns: recent,
  }).catch(() => undefined);

  handlers.onStatus("checking");
  const finance = await isFinanceIntent(trimmed);
  if (!finance) {
    for (const ch of REFUSAL_REPLY.plainText) {
      handlers.onToken(ch);
    }
    const assistantMessage = await persistAssistant(userId, REFUSAL_REPLY);
    return { userMessage, assistantMessage, reply: REFUSAL_REPLY };
  }

  handlers.onStatus("assembling");
  const { system } = await assembleContext(userId, trimmed);
  const openai = createOpenAI({ apiKey: envConfig.openaiApiKey });
  const tools = buildAskTools(userId);

  handlers.onStatus("thinking");
  const result = streamText({
    model: openai(envConfig.askModel),
    system,
    prompt: trimmed,
    tools,
    stopWhen: stepCountIs(6),
  });

  /** Only stream final-answer text — never tool-call plumbing. */
  let full = "";
  let stepText = "";
  let streamToClient = true;

  for await (const part of result.fullStream) {
    if (part.type === "tool-call") {
      streamToClient = false;
      stepText = "";
      handlers.onStatus(statusForTool(part.toolName));
      continue;
    }
    if (part.type === "tool-result") {
      streamToClient = false;
      handlers.onStatus("thinking");
      continue;
    }
    if (part.type === "start-step") {
      stepText = "";
      // Live-stream this step until a tool-call; client clears on tool status.
      streamToClient = true;
      continue;
    }
    if (part.type === "finish-step") {
      if (part.finishReason === "tool-calls") {
        streamToClient = false;
        stepText = "";
      }
      continue;
    }
    if (part.type === "text-delta") {
      const delta = part.text;
      stepText += delta;
      full = stepText;
      if (streamToClient) {
        handlers.onToken(delta);
      }
    }
  }

  // Prefer last step text if available (avoids concatenating tool-step scraps).
  const steps = await result.steps;
  const lastStepText = steps.at(-1)?.text?.trim();
  if (lastStepText) full = lastStepText;

  const reply = parseAskReply(full) ?? fallbackReply(full);
  const assistantMessage = await persistAssistant(userId, reply);
  return { userMessage, assistantMessage, reply };
}

function statusForTool(toolName: string): string {
  switch (toolName) {
    case "search_memory":
    case "remember":
      return "remembering";
    case "get_flexible_cash":
    case "simulate_purchase":
    case "get_period_spend":
    case "get_budgets_summary":
      return "checking";
    case "list_recent_activity":
    case "get_accounts_summary":
    case "get_goals_summary":
      return "assembling";
    case "create_transaction":
    case "delete_transaction":
    case "create_goal":
    case "allocate_to_goal":
    case "toggle_goal_pause":
    case "delete_goal":
      return "saving";
    default:
      return "thinking";
  }
}
