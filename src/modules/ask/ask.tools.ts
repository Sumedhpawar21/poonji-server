import { tool } from "ai";
import { z } from "zod";
import {
  searchMemoriesByPrompt,
  upsertMemories,
  type MemoryKind,
} from "../../lib/memory/qdrant.store.js";
import * as ledgerService from "../ledger/ledger.service.js";
import type { TransactionBody } from "../ledger/ledger.validation.js";

function todayParts() {
  const now = new Date();
  const occurredOn = now.toISOString().slice(0, 10);
  const dateLabel = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
  return {
    occurredOn,
    dateLabel,
    group: "Ask",
    backdated: false as const,
  };
}

function summarizeActivity(activity: Awaited<ReturnType<typeof ledgerService.getLedger>>) {
  const liquid = activity.accounts
    .filter((a) => !a.archived)
    .reduce((s, a) => s + a.balance, 0);
  const earmarked = activity.goals.reduce((s, g) => s + g.saved, 0);
  return {
    flexibleCash: Math.round((liquid - earmarked) * 100) / 100,
    accountCount: activity.accounts.filter((a) => !a.archived).length,
    goalCount: activity.goals.length,
    transactionCount: activity.transactions.length,
  };
}

export function buildAskTools(userId: string) {
  return {
    get_flexible_cash: tool({
      description: "Get liquid cash, earmarked goals total, and flexible cash.",
      inputSchema: z.object({}),
      execute: async () => {
        const activity = await ledgerService.getLedger(userId);
        const liquid = activity.accounts
          .filter((a) => !a.archived)
          .reduce((s, a) => s + a.balance, 0);
        const earmarked = activity.goals.reduce((s, g) => s + g.saved, 0);
        return {
          liquid: Math.round(liquid * 100) / 100,
          earmarked: Math.round(earmarked * 100) / 100,
          flexible: Math.round((liquid - earmarked) * 100) / 100,
        };
      },
    }),

    get_accounts_summary: tool({
      description: "List the user's accounts with balances.",
      inputSchema: z.object({}),
      execute: async () => {
        const activity = await ledgerService.getLedger(userId);
        return activity.accounts
          .filter((a) => !a.archived)
          .map((a) => ({
            id: a.id,
            name: a.name,
            balance: a.balance,
            role: a.role,
          }));
      },
    }),

    list_recent_activity: tool({
      description: "List recent ledger transactions.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(30).optional(),
      }),
      execute: async ({ limit }) => {
        const activity = await ledgerService.getLedger(userId);
        return activity.transactions.slice(0, limit ?? 12).map((tx) => ({
          id: tx.id,
          kind: tx.kind,
          title: tx.title,
          amount: tx.amount,
          category: tx.category,
          accountId: tx.accountId,
          occurredOn: tx.occurredOn,
          paymentMethod: tx.paymentMethod,
        }));
      },
    }),

    get_period_spend: tool({
      description: "Sum expenses optionally filtered by category substring.",
      inputSchema: z.object({
        categoryContains: z.string().optional(),
      }),
      execute: async ({ categoryContains }) => {
        const activity = await ledgerService.getLedger(userId);
        const needle = categoryContains?.toLowerCase().trim();
        const expenses = activity.transactions.filter((tx) => {
          if (tx.kind !== "expense") return false;
          if (!needle) return true;
          return (
            tx.category.toLowerCase().includes(needle) ||
            tx.title.toLowerCase().includes(needle)
          );
        });
        const total = expenses.reduce((s, tx) => s + tx.amount, 0);
        return {
          total: Math.round(total * 100) / 100,
          count: expenses.length,
          sample: expenses.slice(0, 8).map((tx) => ({
            title: tx.title,
            amount: tx.amount,
            category: tx.category,
          })),
        };
      },
    }),

    get_goals_summary: tool({
      description: "List savings goals with progress.",
      inputSchema: z.object({}),
      execute: async () => {
        const activity = await ledgerService.getLedger(userId);
        return activity.goals.map((g) => ({
          id: g.id,
          title: g.title,
          saved: g.saved,
          target: g.target,
          paused: Boolean(g.paused),
          finish: g.finish,
        }));
      },
    }),

    get_budgets_summary: tool({
      description: "List category budgets with spent vs limit for this cycle.",
      inputSchema: z.object({}),
      execute: async () => {
        const activity = await ledgerService.getLedger(userId);
        return activity.budgets.map((b) => ({
          id: b.id,
          name: b.name,
          spent: b.spent,
          limit: b.limit,
          remaining: Math.round((b.limit - b.spent) * 100) / 100,
        }));
      },
    }),

    simulate_purchase: tool({
      description:
        "Simulate whether a purchase fits flexible cash. Returns runway numbers.",
      inputSchema: z.object({
        amount: z.number().positive(),
        label: z.string().optional(),
      }),
      execute: async ({ amount, label }) => {
        const activity = await ledgerService.getLedger(userId);
        const liquid = activity.accounts
          .filter((a) => !a.archived)
          .reduce((s, a) => s + a.balance, 0);
        const earmarked = activity.goals.reduce((s, g) => s + g.saved, 0);
        const flexible = Math.round((liquid - earmarked) * 100) / 100;
        const remaining = Math.round((flexible - amount) * 100) / 100;
        return {
          label: label ?? "Purchase",
          flexible,
          purchase: amount,
          remaining,
          fits: remaining >= 0,
          headline:
            remaining >= 0
              ? "Fits within flexible cash"
              : "Would stretch flexible cash",
          notes: [
            remaining >= 0
              ? `About ₹${remaining.toLocaleString("en-IN")} would remain flexible.`
              : `Short by ₹${Math.abs(remaining).toLocaleString("en-IN")} versus flexible cash.`,
            "Goal earmarks are protected in this simulation.",
          ],
        };
      },
    }),

    search_memory: tool({
      description: "Search personal finance memories for this user.",
      inputSchema: z.object({ query: z.string().min(1) }),
      execute: async ({ query }) => searchMemoriesByPrompt(userId, query, 5),
    }),

    remember: tool({
      description: "Store an explicit finance memory the user asked to remember.",
      inputSchema: z.object({
        text: z.string().min(1).max(400),
        kind: z
          .enum([
            "preference",
            "constraint",
            "rhythm",
            "goal_context",
            "account_context",
            "fact",
          ])
          .optional(),
      }),
      execute: async ({ text, kind }) => {
        await upsertMemories(userId, [
          {
            text: text.trim(),
            kind: (kind ?? "fact") as MemoryKind,
            source: "explicit",
          },
        ]);
        return { stored: true };
      },
    }),

    create_transaction: tool({
      description:
        "Create an expense, income, or transfer in the ledger when the user clearly asks to record it.",
      inputSchema: z.object({
        kind: z.enum(["expense", "income", "transfer"]),
        amount: z.number().positive(),
        title: z.string().min(1).max(200),
        category: z.string().min(1).max(120),
        accountId: z.string().uuid(),
        toAccountId: z.string().uuid().optional(),
        paymentMethod: z
          .enum(["upi", "cash", "card", "netbanking", "wallet", "other"])
          .optional(),
        note: z.string().max(500).optional(),
        icon: z.string().optional(),
      }),
      execute: async (input) => {
        const body: TransactionBody = {
          ...todayParts(),
          kind: input.kind,
          amount: input.amount,
          title: input.title,
          category: input.category,
          accountId: input.accountId,
          toAccountId: input.toAccountId,
          paymentMethod: input.paymentMethod ?? "upi",
          note: input.note,
          icon: input.icon ?? "payments",
        };
        const activity = await ledgerService.createTransaction(userId, body);
        return { ok: true, summary: summarizeActivity(activity) };
      },
    }),

    delete_transaction: tool({
      description: "Delete a transaction by id when the user clearly asks.",
      inputSchema: z.object({ id: z.string().uuid() }),
      execute: async ({ id }) => {
        const activity = await ledgerService.deleteTransaction(userId, id);
        return { ok: true, summary: summarizeActivity(activity) };
      },
    }),

    create_goal: tool({
      description: "Create a savings goal when the user asks.",
      inputSchema: z.object({
        title: z.string().min(1).max(120),
        target: z.number().positive(),
      }),
      execute: async ({ title, target }) => {
        const activity = await ledgerService.createGoal(userId, {
          title,
          target,
        });
        return { ok: true, summary: summarizeActivity(activity) };
      },
    }),

    allocate_to_goal: tool({
      description: "Earmark flexible cash toward a goal.",
      inputSchema: z.object({
        goalId: z.string().uuid(),
        amount: z.number().positive(),
      }),
      execute: async ({ goalId, amount }) => {
        const activity = await ledgerService.allocateToGoal(userId, goalId, {
          amount,
        });
        return { ok: true, summary: summarizeActivity(activity) };
      },
    }),

    toggle_goal_pause: tool({
      description: "Pause or resume a goal.",
      inputSchema: z.object({ goalId: z.string().uuid() }),
      execute: async ({ goalId }) => {
        const activity = await ledgerService.toggleGoalPause(userId, goalId);
        return { ok: true, summary: summarizeActivity(activity) };
      },
    }),

    delete_goal: tool({
      description: "Delete a goal when the user clearly asks.",
      inputSchema: z.object({ goalId: z.string().uuid() }),
      execute: async ({ goalId }) => {
        const activity = await ledgerService.deleteGoal(userId, goalId);
        return { ok: true, summary: summarizeActivity(activity) };
      },
    }),
  };
}
