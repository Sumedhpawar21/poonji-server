import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { z } from "zod";
import { envConfig } from "../../config/envConfig.js";
import { AppError } from "../../lib/errors/AppError.js";
import * as ledgerService from "../ledger/ledger.service.js";
import type { TransactionBody } from "../ledger/ledger.validation.js";
import type { LedgerActivity } from "../ledger/ledger.utils.js";
import { countUnreadNotices } from "../notifications/notifications.service.js";
import * as settingsService from "../settings/settings.service.js";

function money(value: number) {
  return Math.round(value * 100) / 100;
}

function inRange(occurredOn: string, from?: string, to?: string) {
  if (from && occurredOn < from) return false;
  if (to && occurredOn > to) return false;
  return true;
}

function todayParts() {
  const now = new Date();
  const occurredOn = now.toISOString().slice(0, 10);
  const dateLabel = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
  return { occurredOn, dateLabel, group: dateLabel, backdated: false as const };
}

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export type HomeSummary = {
  greeting: string;
  payday: number;
  balance: number;
  income: number;
  expense: number;
  net: number;
  incomeCount: number;
  expenseCount: number;
  from: string;
  to: string;
  recent: LedgerActivity["transactions"];
  unreadNotices: number;
  stable: boolean;
};

export async function getHomeSummary(
  userId: string,
  range?: { from?: string; to?: string },
): Promise<HomeSummary> {
  const [activity, settings, unreadNotices] = await Promise.all([
    ledgerService.getLedger(userId),
    settingsService.getSettingsBundle(userId),
    countUnreadNotices(userId).catch(() => 0),
  ]);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    .toISOString()
    .slice(0, 10);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
    .toISOString()
    .slice(0, 10);
  const from = range?.from ?? monthStart;
  const to = range?.to ?? monthEnd;

  const ranged = activity.transactions.filter((tx) =>
    inRange(tx.occurredOn, from, to),
  );
  const incomeTx = ranged.filter((tx) => tx.kind === "income");
  const expenseTx = ranged.filter((tx) => tx.kind === "expense");
  const income = money(incomeTx.reduce((s, tx) => s + tx.amount, 0));
  const expense = money(expenseTx.reduce((s, tx) => s + tx.amount, 0));
  const balance = money(
    activity.accounts
      .filter((a) => !a.archived)
      .reduce((s, a) => s + a.balance, 0),
  );

  return {
    greeting: greetingForNow(),
    payday: settings.settings.payday,
    balance,
    income,
    expense,
    net: money(income - expense),
    incomeCount: incomeTx.length,
    expenseCount: expenseTx.length,
    from,
    to,
    recent: ranged.slice(0, 4),
    unreadNotices,
    stable: balance >= 0,
  };
}

const parseSchema = z.object({
  intent: z.enum(["transaction", "ask", "unclear"]),
  kind: z.enum(["expense", "income", "transfer"]).optional(),
  amount: z.number().positive().optional(),
  title: z.string().min(1).max(200).optional(),
  category: z.string().min(1).max(120).optional(),
  paymentMethod: z
    .enum(["upi", "cash", "card", "netbanking", "wallet", "other"])
    .optional(),
  note: z.string().max(500).optional(),
  accountNameHint: z.string().max(80).optional(),
  askPrompt: z.string().max(500).optional(),
  icon: z.string().max(64).optional(),
});

export type QuickLogResult =
  | {
      kind: "transaction";
      message: string;
      parsed: {
        kind: "expense" | "income" | "transfer";
        amount: number;
        title: string;
        category: string;
      };
      activity: LedgerActivity;
    }
  | {
      kind: "ask";
      prompt: string;
      message: string;
    }
  | {
      kind: "unclear";
      message: string;
    };

export async function quickLog(
  userId: string,
  text: string,
): Promise<QuickLogResult> {
  if (!envConfig.openaiApiKey) {
    throw new AppError("Companion unavailable. Add OPENAI_API_KEY.", 503);
  }

  const trimmed = text.trim();
  if (!trimmed) throw new AppError("Describe the spend or income.", 400);

  const activity = await ledgerService.getLedger(userId);
  const accounts = activity.accounts.filter((a) => !a.archived);
  if (accounts.length === 0) {
    throw new AppError("Add an account before logging.", 400);
  }

  const openai = createOpenAI({ apiKey: envConfig.openaiApiKey });
  const accountLines = accounts
    .map((a) => `- ${a.id} | ${a.name} | ₹${a.balance}`)
    .join("\n");

  const { object } = await generateObject({
    model: openai(envConfig.askModel),
    schema: parseSchema,
    prompt: [
      "You parse natural-language money logs for Poonji (India, ₹).",
      "Decide intent:",
      "- transaction: user wants to record expense/income/transfer now",
      "- ask: question about affordability, spend analysis, goals, advice → send to Ask",
      "- unclear: missing amount or cannot parse",
      "",
      "For transaction: extract kind, amount (number), short title, category, paymentMethod if mentioned.",
      "Prefer expense when they paid/spent/bought. Prefer income when salary/received/got paid.",
      "Categories like Food & Dining, Groceries, Transport / Commute, Shopping & Personal, Bills, Other.",
      "Icons: restaurant, local-cafe, shopping-bag, directions-subway, payments, etc.",
      "accountNameHint: match an account name if mentioned, else omit.",
      "",
      `Accounts:\n${accountLines}`,
      "",
      `User text:\n${trimmed}`,
    ].join("\n"),
  });

  if (object.intent === "ask") {
    return {
      kind: "ask",
      prompt: object.askPrompt?.trim() || trimmed,
      message: "Opening Ask with your question.",
    };
  }

  if (
    object.intent !== "transaction" ||
    !object.amount ||
    !object.kind ||
    !object.title
  ) {
    return {
      kind: "unclear",
      message:
        "Add an amount and what it was for — e.g. “Paid ₹420 for Swiggy”.",
    };
  }

  let accountId = accounts[0].id;
  const hint = object.accountNameHint?.toLowerCase().trim();
  if (hint) {
    const match = accounts.find((a) => a.name.toLowerCase().includes(hint));
    if (match) accountId = match.id;
  }

  const body: TransactionBody = {
    ...todayParts(),
    kind: object.kind,
    amount: object.amount,
    title: object.title.trim(),
    category: object.category?.trim() || "Other",
    icon: object.icon?.trim() || "payments",
    paymentMethod: object.paymentMethod ?? "upi",
    accountId,
    note: object.note?.trim() || object.category?.trim() || "Quick log",
  };

  if (object.kind === "transfer") {
    if (accounts.length < 2) {
      return {
        kind: "unclear",
        message: "Need two accounts to log a transfer.",
      };
    }
    body.toAccountId = accounts.find((a) => a.id !== accountId)?.id;
  }

  const next = await ledgerService.createTransaction(userId, body);
  return {
    kind: "transaction",
    message: `Logged ${object.kind} · ${object.title} · ₹${object.amount}`,
    parsed: {
      kind: object.kind,
      amount: object.amount,
      title: object.title.trim(),
      category: body.category,
    },
    activity: next,
  };
}
