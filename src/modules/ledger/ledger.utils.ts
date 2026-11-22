import type { accounts, budgets, goals, transactions } from "../../db/schema/index.js";
import {
  decryptOptional,
  decryptPii,
  encryptOptional,
  encryptPii,
} from "../../lib/pii/index.js";
import type {
  PublicFact,
  PublicSettings,
} from "../settings/settings.utils.js";

export type { PublicFact, PublicSettings };

export type AccountRow = typeof accounts.$inferSelect;
export type TransactionRow = typeof transactions.$inferSelect;
export type GoalRow = typeof goals.$inferSelect;
export type BudgetRow = typeof budgets.$inferSelect;
export type TxKind = "expense" | "income" | "transfer";
export type PaymentMethod =
  | "upi"
  | "cash"
  | "card"
  | "netbanking"
  | "wallet"
  | "other";

export type PublicAccount = {
  id: string;
  name: string;
  role: string;
  detail: string;
  icon: string;
  opening: number;
  balance: number;
  started: string;
  last: string;
  archived?: boolean;
};

export type PublicTransaction = {
  id: string;
  kind: TxKind;
  title: string;
  note: string;
  accountId: string;
  toAccountId?: string;
  amount: number;
  category: string;
  icon: string;
  paymentMethod: PaymentMethod;
  occurredOn: string;
  dateLabel: string;
  group: string;
  time: string;
  backdated?: boolean;
  badge?: string;
};

export type PublicGoal = {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  heldIn: string;
  saved: number;
  target: number;
  cadence: string;
  finish: string;
  paused?: boolean;
  queued?: string;
};

export type PublicBudget = {
  id: string;
  name: string;
  categoryKey: string;
  icon: string;
  limit: number;
  spent: number;
  note: string;
};

export type PublicCommitmentLite = {
  id: string;
  title: string;
  detail: string;
  amount: number;
  when: string;
  icon: string;
  status: "due" | "scheduled" | "paid";
  upcoming: boolean;
};

export type PublicNoticeLite = {
  id: string;
  group: "bills" | "cycle" | "system";
  title: string;
  body: string;
  icon: string;
  time: string;
  unread: boolean;
  commitmentId?: string;
  habitId?: string;
  deepLink?: string;
};

export type LedgerActivity = {
  accounts: PublicAccount[];
  transactions: PublicTransaction[];
  goals: PublicGoal[];
  budgets: PublicBudget[];
  commitments: PublicCommitmentLite[];
  notices: PublicNoticeLite[];
  settings: PublicSettings;
  facts: PublicFact[];
};

/** Map expense categories → budget categoryKey for spend rollup. */
export const BUDGET_CATEGORY_KEYS: Record<string, string> = {
  "Food & Dining": "food",
  "Work & Coffee": "food",
  Groceries: "shopping",
  "Transport / Commute": "commute",
  Commute: "commute",
  "Shopping & Personal": "shopping",
  Bills: "bills",
  Other: "other",
};

export const DEFAULT_STARTER_BUDGETS = [
  { name: "Food & Dining", categoryKey: "food", icon: "restaurant", limit: 18000 },
  { name: "Commute & Metro", categoryKey: "commute", icon: "directions-subway", limit: 6000 },
  { name: "Shopping & Personal", categoryKey: "shopping", icon: "shopping-bag", limit: 10000 },
] as const;

export function encryptBudgetFields(input: { name: string; note?: string | null }) {
  return {
    nameCipher: encryptPii(input.name),
    noteCipher: encryptOptional(input.note ?? null),
  };
}

export function toPublicBudget(row: BudgetRow, spent: number): PublicBudget {
  return {
    id: row.id,
    name: decryptPii(row.nameCipher),
    categoryKey: row.categoryKey,
    icon: row.icon,
    limit: money(row.limitAmount),
    spent: money(spent),
    note: decryptOptional(row.noteCipher) ?? "",
  };
}

export function spentByBudgetKey(txRows: PublicTransaction[]) {
  const map = new Map<string, number>();
  for (const tx of txRows) {
    if (tx.kind !== "expense") continue;
    const key = BUDGET_CATEGORY_KEYS[tx.category] ?? "other";
    map.set(key, money((map.get(key) ?? 0) + tx.amount));
  }
  return map;
}

export function money(value: number) {
  return Math.round(value * 100) / 100;
}

export function toPublicAccount(row: AccountRow): PublicAccount {
  return {
    id: row.id,
    name: decryptPii(row.nameCipher),
    role: row.role,
    detail: decryptPii(row.detailCipher),
    icon: row.icon,
    opening: money(row.opening),
    balance: money(row.balance),
    started: row.started,
    last: decryptPii(row.lastCipher),
    archived: row.archived || undefined,
  };
}

export function toPublicTransaction(row: TransactionRow): PublicTransaction {
  return {
    id: row.id,
    kind: row.kind,
    title: decryptPii(row.titleCipher),
    note: decryptPii(row.noteCipher),
    accountId: row.accountId,
    toAccountId: row.toAccountId ?? undefined,
    amount: money(row.amount),
    category: row.category,
    icon: row.icon,
    paymentMethod: row.paymentMethod as PaymentMethod,
    occurredOn: String(row.occurredOn).slice(0, 10),
    dateLabel: row.dateLabel,
    group: row.groupLabel,
    time: row.timeLabel,
    backdated: row.backdated || undefined,
    badge: row.badge ?? undefined,
  };
}

export function encryptAccountFields(input: {
  name: string;
  detail: string;
  last: string;
}) {
  return {
    nameCipher: encryptPii(input.name),
    detailCipher: encryptPii(input.detail),
    lastCipher: encryptPii(input.last),
  };
}

export function encryptTransactionFields(input: {
  title: string;
  note: string;
}) {
  return {
    titleCipher: encryptPii(input.title),
    noteCipher: encryptPii(input.note),
  };
}

export function toPublicGoal(row: GoalRow): PublicGoal {
  return {
    id: row.id,
    title: decryptPii(row.titleCipher),
    subtitle: decryptOptional(row.subtitleCipher) ?? "",
    icon: row.icon,
    heldIn: decryptPii(row.heldInCipher),
    saved: money(row.saved),
    target: money(row.target),
    cadence: decryptPii(row.cadenceCipher),
    finish: decryptPii(row.finishCipher),
    paused: row.paused || undefined,
    queued: decryptOptional(row.queuedCipher) ?? undefined,
  };
}

export function encryptGoalFields(input: {
  title: string;
  subtitle?: string | null;
  heldIn: string;
  cadence: string;
  finish: string;
  queued?: string | null;
}) {
  return {
    titleCipher: encryptPii(input.title),
    subtitleCipher: encryptOptional(input.subtitle ?? null),
    heldInCipher: encryptPii(input.heldIn),
    cadenceCipher: encryptPii(input.cadence),
    finishCipher: encryptPii(input.finish),
    queuedCipher: encryptOptional(input.queued ?? null),
  };
}

/** Apply tx effect to in-memory balance map (direction 1 = post, -1 = reverse). */
export function applyBalanceDelta(
  balances: Map<string, number>,
  tx: {
    kind: TxKind;
    amount: number;
    accountId: string;
    toAccountId?: string | null;
  },
  direction: 1 | -1,
) {
  const amount = money(tx.amount * direction);
  const from = balances.get(tx.accountId);
  if (from === undefined) return;

  if (tx.kind === "expense") {
    balances.set(tx.accountId, money(from - amount));
  } else if (tx.kind === "income") {
    balances.set(tx.accountId, money(from + amount));
  } else if (tx.toAccountId) {
    const to = balances.get(tx.toAccountId);
    balances.set(tx.accountId, money(from - amount));
    if (to !== undefined) {
      balances.set(tx.toAccountId, money(to + amount));
    }
  }
}

export function expectedBalanceFromRows(
  opening: number,
  accountId: string,
  txs: Array<{
    kind: TxKind;
    amount: number;
    accountId: string;
    toAccountId?: string | null;
  }>,
) {
  let balance = opening;
  for (const tx of txs) {
    if (tx.kind === "expense" && tx.accountId === accountId) {
      balance = money(balance - tx.amount);
    } else if (tx.kind === "income" && tx.accountId === accountId) {
      balance = money(balance + tx.amount);
    } else if (tx.kind === "transfer") {
      if (tx.accountId === accountId) balance = money(balance - tx.amount);
      if (tx.toAccountId === accountId) balance = money(balance + tx.amount);
    }
  }
  return balance;
}

export const DEFAULT_STARTER_ACCOUNTS = [
  {
    name: "Primary account",
    role: "Main ledger",
    detail: "Starting balance",
    icon: "account-balance",
    opening: 0,
    started: "Started today",
    last: "No activity yet",
  },
] as const;
