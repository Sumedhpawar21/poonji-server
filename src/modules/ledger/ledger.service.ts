import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { accounts, budgets, goals, transactions } from "../../db/schema/index.js";
import { AppError } from "../../lib/errors/AppError.js";
import { encryptPii } from "../../lib/pii/index.js";
import { listCommitments } from "../commitments/commitments.service.js";
import { listNotices } from "../notifications/notifications.service.js";
import { getSettingsBundle } from "../settings/settings.service.js";
import type {
  AllocateGoalBody,
  CreateAccountBody,
  CreateBudgetBody,
  CreateGoalBody,
  PatchAccountBody,
  PatchBudgetBody,
  TransactionBody,
} from "./ledger.validation.js";
import {
  DEFAULT_STARTER_ACCOUNTS,
  DEFAULT_STARTER_BUDGETS,
  applyBalanceDelta,
  encryptAccountFields,
  encryptBudgetFields,
  encryptGoalFields,
  encryptTransactionFields,
  expectedBalanceFromRows,
  money,
  spentByBudgetKey,
  toPublicAccount,
  toPublicBudget,
  toPublicGoal,
  toPublicTransaction,
  type LedgerActivity,
  type TxKind,
} from "./ledger.utils.js";

async function loadActivity(userId: string): Promise<LedgerActivity> {
  const [
    accountRows,
    txRows,
    goalRows,
    budgetRows,
    settingsBundle,
    commitmentList,
    noticeList,
  ] = await Promise.all([
    db.select().from(accounts).where(eq(accounts.userId, userId)),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.userId, userId))
      .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt)),
    db
      .select()
      .from(goals)
      .where(eq(goals.userId, userId))
      .orderBy(desc(goals.createdAt)),
    db
      .select()
      .from(budgets)
      .where(eq(budgets.userId, userId))
      .orderBy(desc(budgets.createdAt)),
    getSettingsBundle(userId),
    listCommitments(userId).catch(() => []),
    listNotices(userId).catch(() => []),
  ]);

  const publicTx = txRows.map(toPublicTransaction);
  const spentMap = spentByBudgetKey(publicTx);

  return {
    accounts: accountRows.map(toPublicAccount),
    transactions: publicTx,
    goals: goalRows.map(toPublicGoal),
    budgets: budgetRows.map((row) =>
      toPublicBudget(row, spentMap.get(row.categoryKey) ?? 0),
    ),
    commitments: commitmentList,
    notices: noticeList,
    settings: settingsBundle.settings,
    facts: settingsBundle.facts,
  };
}

async function ensureStarterAccounts(userId: string) {
  const existing = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.userId, userId))
    .limit(1);

  if (existing.length > 0) return;

  for (const starter of DEFAULT_STARTER_ACCOUNTS) {
    const encrypted = encryptAccountFields({
      name: starter.name,
      detail: starter.detail,
      last: starter.last,
    });
    await db.insert(accounts).values({
      userId,
      ...encrypted,
      role: starter.role,
      icon: starter.icon,
      opening: starter.opening,
      balance: starter.opening,
      started: starter.started,
      archived: false,
    });
  }
}

async function ensureStarterBudgets(userId: string) {
  const existing = await db
    .select({ id: budgets.id })
    .from(budgets)
    .where(eq(budgets.userId, userId))
    .limit(1);
  if (existing.length > 0) return;

  for (const starter of DEFAULT_STARTER_BUDGETS) {
    await db.insert(budgets).values({
      userId,
      ...encryptBudgetFields({ name: starter.name, note: "Cycle limit" }),
      categoryKey: starter.categoryKey,
      icon: starter.icon,
      limitAmount: starter.limit,
    });
  }
}

export async function getLedger(userId: string): Promise<LedgerActivity> {
  await ensureStarterAccounts(userId);
  await ensureStarterBudgets(userId);
  return loadActivity(userId);
}

async function requireActiveAccount(userId: string, accountId: string) {
  const [row] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
    .limit(1);

  if (!row || row.archived) {
    throw new AppError("Choose an active account.", 400);
  }
  return row;
}

async function requireOwnedTransaction(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(transactions)
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
    .limit(1);

  if (!row) {
    throw new AppError("That entry is no longer in the ledger.", 404);
  }
  return row;
}

function lastLine(title: string, dateLabel: string) {
  return `${title} · ${dateLabel}`;
}

export async function createTransaction(
  userId: string,
  input: TransactionBody,
): Promise<LedgerActivity> {
  const from = await requireActiveAccount(userId, input.accountId);
  if (input.kind === "transfer") {
    if (!input.toAccountId) {
      throw new AppError("Choose two different accounts.", 400);
    }
    await requireActiveAccount(userId, input.toAccountId);
  }

  const title = input.title.trim();
  const note = (input.note?.trim() || input.category).trim();
  const amount = money(input.amount);
  const encrypted = encryptTransactionFields({ title, note });

  const balances = new Map<string, number>([[from.id, from.balance]]);
  if (input.toAccountId) {
    const to = await requireActiveAccount(userId, input.toAccountId);
    balances.set(to.id, to.balance);
  }

  applyBalanceDelta(
    balances,
    {
      kind: input.kind,
      amount,
      accountId: input.accountId,
      toAccountId: input.toAccountId,
    },
    1,
  );

  await db.transaction(async (tx) => {
    await tx.insert(transactions).values({
      userId,
      kind: input.kind,
      ...encrypted,
      accountId: input.accountId,
      toAccountId: input.kind === "transfer" ? input.toAccountId : null,
      amount,
      category: input.category,
      icon: input.icon,
      paymentMethod: input.paymentMethod ?? "upi",
      occurredOn: input.occurredOn,
      dateLabel: input.dateLabel,
      groupLabel: input.group,
      timeLabel: input.dateLabel,
      backdated: Boolean(input.backdated),
      badge: input.backdated ? "Backdated" : null,
    });

    for (const [accountId, balance] of balances) {
      await tx
        .update(accounts)
        .set({
          balance,
          lastCipher: encryptPii(lastLine(title, input.dateLabel)),
          updatedAt: new Date(),
        })
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
    }
  });

  return loadActivity(userId);
}

export async function updateTransaction(
  userId: string,
  id: string,
  input: TransactionBody,
): Promise<LedgerActivity> {
  const previous = await requireOwnedTransaction(userId, id);
  await requireActiveAccount(userId, input.accountId);
  if (input.kind === "transfer") {
    if (!input.toAccountId) {
      throw new AppError("Choose two different accounts.", 400);
    }
    await requireActiveAccount(userId, input.toAccountId);
  }

  const title = input.title.trim();
  const note = (input.note?.trim() || input.category).trim();
  const amount = money(input.amount);
  const encrypted = encryptTransactionFields({ title, note });

  const accountRows = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, userId));
  const balances = new Map(accountRows.map((row) => [row.id, row.balance]));

  applyBalanceDelta(
    balances,
    {
      kind: previous.kind as TxKind,
      amount: previous.amount,
      accountId: previous.accountId,
      toAccountId: previous.toAccountId,
    },
    -1,
  );
  applyBalanceDelta(
    balances,
    {
      kind: input.kind,
      amount,
      accountId: input.accountId,
      toAccountId: input.toAccountId,
    },
    1,
  );

  await db.transaction(async (tx) => {
    await tx
      .update(transactions)
      .set({
        kind: input.kind,
        ...encrypted,
        accountId: input.accountId,
        toAccountId: input.kind === "transfer" ? input.toAccountId : null,
        amount,
        category: input.category,
        icon: input.icon,
        paymentMethod: input.paymentMethod ?? "upi",
        occurredOn: input.occurredOn,
        dateLabel: input.dateLabel,
        groupLabel: input.group,
        timeLabel: input.dateLabel,
        backdated: Boolean(input.backdated),
        badge: input.backdated ? "Backdated" : null,
        updatedAt: new Date(),
      })
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));

    for (const [accountId, balance] of balances) {
      const touched =
        accountId === previous.accountId ||
        accountId === previous.toAccountId ||
        accountId === input.accountId ||
        accountId === input.toAccountId;
      if (!touched) continue;
      await tx
        .update(accounts)
        .set({
          balance,
          lastCipher: encryptPii(lastLine(title, input.dateLabel)),
          updatedAt: new Date(),
        })
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
    }
  });

  return loadActivity(userId);
}

export async function deleteTransaction(
  userId: string,
  id: string,
): Promise<LedgerActivity> {
  const previous = await requireOwnedTransaction(userId, id);
  const accountRows = await db
    .select()
    .from(accounts)
    .where(eq(accounts.userId, userId));
  const balances = new Map(accountRows.map((row) => [row.id, row.balance]));

  applyBalanceDelta(
    balances,
    {
      kind: previous.kind as TxKind,
      amount: previous.amount,
      accountId: previous.accountId,
      toAccountId: previous.toAccountId,
    },
    -1,
  );

  await db.transaction(async (tx) => {
    await tx
      .delete(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, userId)));

    const touched = [previous.accountId, previous.toAccountId].filter(
      Boolean,
    ) as string[];
    for (const accountId of touched) {
      const balance = balances.get(accountId);
      if (balance === undefined) continue;
      await tx
        .update(accounts)
        .set({
          balance,
          lastCipher: encryptPii("Entry removed"),
          updatedAt: new Date(),
        })
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));
    }
  });

  return loadActivity(userId);
}

export async function createAccount(
  userId: string,
  input: CreateAccountBody,
): Promise<LedgerActivity> {
  const name = input.name.trim();
  const opening = money(input.opening);
  const encrypted = encryptAccountFields({
    name,
    detail: input.detail?.trim() || "Added manually",
    last: "Opening balance recorded",
  });

  await db.insert(accounts).values({
    userId,
    ...encrypted,
    role: input.role?.trim() || "Manual ledger",
    icon: input.icon?.trim() || "account-balance-wallet",
    opening,
    balance: opening,
    started: "Started today",
    archived: false,
  });

  return loadActivity(userId);
}

export async function patchAccount(
  userId: string,
  id: string,
  input: PatchAccountBody,
): Promise<LedgerActivity> {
  const [account] = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, id), eq(accounts.userId, userId)))
    .limit(1);

  if (!account) {
    throw new AppError("Account not found.", 404);
  }

  if (input.action === "restore") {
    await db
      .update(accounts)
      .set({
        archived: false,
        role: "Restored ledger",
        updatedAt: new Date(),
      })
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
    return loadActivity(userId);
  }

  const txRows = await db
    .select()
    .from(transactions)
    .where(eq(transactions.userId, userId));

  const expected = expectedBalanceFromRows(
    account.opening,
    account.id,
    txRows.map((row) => ({
      kind: row.kind as TxKind,
      amount: row.amount,
      accountId: row.accountId,
      toAccountId: row.toAccountId,
    })),
  );

  if (input.action === "adjust_opening") {
    const opening = money(account.opening + (account.balance - expected));
    await db
      .update(accounts)
      .set({ opening, updatedAt: new Date() })
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
  } else {
    await db
      .update(accounts)
      .set({ balance: expected, updatedAt: new Date() })
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)));
  }

  return loadActivity(userId);
}

async function requireOwnedGoal(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(goals)
    .where(and(eq(goals.id, id), eq(goals.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Goal not found.", 404);
  return row;
}

async function liquidForUser(userId: string) {
  const rows = await db
    .select()
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.archived, false)));
  return money(rows.reduce((sum, row) => sum + row.balance, 0));
}

async function earmarkedForUser(userId: string) {
  const rows = await db.select().from(goals).where(eq(goals.userId, userId));
  return money(rows.reduce((sum, row) => sum + row.saved, 0));
}

export async function createGoal(
  userId: string,
  input: CreateGoalBody,
): Promise<LedgerActivity> {
  const title = input.title.trim();
  const target = money(input.target);
  if (!title || target <= 0) {
    throw new AppError("Name the goal and set a target.", 400);
  }

  const encrypted = encryptGoalFields({
    title,
    subtitle: input.subtitle?.trim() || "New goal",
    heldIn: input.heldIn?.trim() || "Earmarked in your ledger",
    cadence: input.cadence?.trim() || "Manual contributions",
    finish: input.finish?.trim() || "Open",
  });

  await db.insert(goals).values({
    userId,
    ...encrypted,
    icon: input.icon?.trim() || "flag",
    saved: 0,
    target,
    paused: false,
  });

  return loadActivity(userId);
}

export async function allocateToGoal(
  userId: string,
  id: string,
  input: AllocateGoalBody,
): Promise<LedgerActivity> {
  const goal = await requireOwnedGoal(userId, id);
  const amount = money(input.amount);
  if (amount <= 0) throw new AppError("Choose an amount to earmark.", 400);

  const liquid = await liquidForUser(userId);
  const earmarked = await earmarkedForUser(userId);
  const flexible = money(liquid - earmarked);
  if (amount > flexible) {
    throw new AppError("That is more than the current flexible cash.", 400);
  }

  const nextSaved = Math.min(goal.target, money(goal.saved + amount));
  await db
    .update(goals)
    .set({ saved: nextSaved, updatedAt: new Date() })
    .where(and(eq(goals.id, id), eq(goals.userId, userId)));

  return loadActivity(userId);
}

export async function toggleGoalPause(
  userId: string,
  id: string,
): Promise<LedgerActivity> {
  const goal = await requireOwnedGoal(userId, id);
  const current = toPublicGoal(goal);
  const paused = !goal.paused;
  const encrypted = encryptGoalFields({
    title: current.title,
    subtitle: paused ? "Paused temporarily" : "Resumed gently",
    heldIn: current.heldIn,
    cadence: current.cadence,
    finish: paused ? "When you resume" : current.finish,
    queued: current.queued,
  });

  await db
    .update(goals)
    .set({
      paused,
      subtitleCipher: encrypted.subtitleCipher,
      finishCipher: encrypted.finishCipher,
      updatedAt: new Date(),
    })
    .where(and(eq(goals.id, id), eq(goals.userId, userId)));

  return loadActivity(userId);
}

export async function deleteGoal(
  userId: string,
  id: string,
): Promise<LedgerActivity> {
  await requireOwnedGoal(userId, id);
  await db
    .delete(goals)
    .where(and(eq(goals.id, id), eq(goals.userId, userId)));
  return loadActivity(userId);
}

async function requireOwnedBudget(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.id, id), eq(budgets.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Budget not found.", 404);
  return row;
}

export async function createBudget(
  userId: string,
  input: CreateBudgetBody,
): Promise<LedgerActivity> {
  await ensureStarterBudgets(userId);
  const name = input.name.trim();
  const limit = money(input.limit);
  if (!name || limit <= 0) {
    throw new AppError("Name the budget and set a limit.", 400);
  }
  const categoryKey =
    input.categoryKey?.trim().toLowerCase() ||
    name.toLowerCase().replace(/\s+/g, "_").slice(0, 40);

  await db.insert(budgets).values({
    userId,
    ...encryptBudgetFields({ name, note: input.note?.trim() || "Cycle limit" }),
    categoryKey,
    icon: input.icon?.trim() || "pie-chart",
    limitAmount: limit,
  });

  return loadActivity(userId);
}

export async function patchBudget(
  userId: string,
  id: string,
  input: PatchBudgetBody,
): Promise<LedgerActivity> {
  const row = await requireOwnedBudget(userId, id);
  const current = toPublicBudget(row, 0);
  const name = input.name?.trim() || current.name;
  const note =
    input.note !== undefined ? input.note?.trim() || "" : current.note;
  const limit =
    input.limit !== undefined ? money(input.limit) : current.limit;
  if (limit <= 0) throw new AppError("Set a limit greater than zero.", 400);

  const encrypted = encryptBudgetFields({ name, note });
  await db
    .update(budgets)
    .set({
      ...encrypted,
      icon: input.icon?.trim() || row.icon,
      limitAmount: limit,
      updatedAt: new Date(),
    })
    .where(and(eq(budgets.id, id), eq(budgets.userId, userId)));

  return loadActivity(userId);
}

export async function deleteBudget(
  userId: string,
  id: string,
): Promise<LedgerActivity> {
  await requireOwnedBudget(userId, id);
  await db
    .delete(budgets)
    .where(and(eq(budgets.id, id), eq(budgets.userId, userId)));
  return loadActivity(userId);
}
