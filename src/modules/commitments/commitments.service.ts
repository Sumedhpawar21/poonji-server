import { and, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { commitments } from "../../db/schema/index.js";
import { AppError } from "../../lib/errors/AppError.js";
import {
  nextMonthlyFire,
  nextWeeklyFire,
  toZonedParts,
} from "../../lib/schedule/time.js";
import * as ledgerService from "../ledger/ledger.service.js";
import type { LedgerActivity } from "../ledger/ledger.utils.js";
import type {
  CreateCommitmentBody,
  PatchCommitmentBody,
} from "./commitments.validation.js";
import {
  encryptCommitmentFields,
  toPublicCommitment,
  type PublicCommitment,
} from "./commitments.utils.js";

function computeNextFire(input: {
  recurrence: "monthly" | "weekly";
  monthlyDay?: number | null;
  weeklyDow?: number | null;
  remindAtLocal: string;
  from?: Date;
}) {
  const from = input.from ?? new Date();
  if (input.recurrence === "weekly") {
    return nextWeeklyFire(from, input.weeklyDow ?? 1, input.remindAtLocal);
  }
  return nextMonthlyFire(from, input.monthlyDay ?? 1, input.remindAtLocal);
}

export async function listCommitments(
  userId: string,
): Promise<PublicCommitment[]> {
  const rows = await db
    .select()
    .from(commitments)
    .where(eq(commitments.userId, userId));
  return rows.map(toPublicCommitment);
}

export async function createCommitment(
  userId: string,
  input: CreateCommitmentBody,
): Promise<PublicCommitment[]> {
  const remindAtLocal = input.remindAtLocal ?? "09:00";
  const recurrence = input.recurrence;
  const nextFireAt = computeNextFire({
    recurrence,
    monthlyDay: input.monthlyDay,
    weeklyDow: input.weeklyDow,
    remindAtLocal,
  });

  await db.insert(commitments).values({
    userId,
    ...encryptCommitmentFields({
      title: input.title.trim(),
      detail: input.detail?.trim() || null,
    }),
    amount: Math.round(input.amount * 100) / 100,
    icon: input.icon ?? "event",
    categoryKey: input.categoryKey ?? "bills",
    recurrence,
    monthlyDay: recurrence === "monthly" ? input.monthlyDay ?? 1 : null,
    weeklyDow: recurrence === "weekly" ? input.weeklyDow ?? 1 : null,
    remindAtLocal,
    status: "active",
    accountId: input.accountId ?? null,
    nextFireAt,
  });

  return listCommitments(userId);
}

export async function patchCommitment(
  userId: string,
  id: string,
  input: PatchCommitmentBody,
): Promise<PublicCommitment[]> {
  const [row] = await db
    .select()
    .from(commitments)
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Commitment not found.", 404);

  const title = input.title?.trim() ?? undefined;
  const detail = input.detail !== undefined ? input.detail.trim() : undefined;
  const remindAtLocal = input.remindAtLocal ?? row.remindAtLocal;
  const monthlyDay = input.monthlyDay ?? row.monthlyDay;
  const weeklyDow = input.weeklyDow ?? row.weeklyDow;
  const status = input.status ?? row.status;

  const nextFireAt =
    status === "active"
      ? computeNextFire({
          recurrence: row.recurrence,
          monthlyDay,
          weeklyDow,
          remindAtLocal,
        })
      : row.nextFireAt;

  await db
    .update(commitments)
    .set({
      ...(title || detail !== undefined
        ? encryptCommitmentFields({
            title: title ?? toPublicCommitment(row).title,
            detail:
              detail !== undefined
                ? detail
                : toPublicCommitment(row).detail,
          })
        : {}),
      amount:
        input.amount != null
          ? Math.round(input.amount * 100) / 100
          : row.amount,
      icon: input.icon ?? row.icon,
      remindAtLocal,
      monthlyDay,
      weeklyDow,
      status,
      nextFireAt,
      updatedAt: new Date(),
    })
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)));

  return listCommitments(userId);
}

export async function deleteCommitment(userId: string, id: string) {
  const result = await db
    .delete(commitments)
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)))
    .returning({ id: commitments.id });
  if (result.length === 0) throw new AppError("Commitment not found.", 404);
  return listCommitments(userId);
}

function categoryFromKey(key: string) {
  const map: Record<string, string> = {
    bills: "Bills",
    food: "Food & Dining",
    commute: "Transport / Commute",
    shopping: "Shopping & Personal",
    other: "Other",
  };
  return map[key] ?? "Bills";
}

/** Mark paid: log expense + bump next_fire_at. */
export async function markCommitmentPaid(
  userId: string,
  id: string,
): Promise<LedgerActivity> {
  const [row] = await db
    .select()
    .from(commitments)
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Commitment not found.", 404);

  const pub = toPublicCommitment(row);
  const activity = await ledgerService.getLedger(userId);
  const accountId =
    row.accountId ??
    activity.accounts.find((a) => !a.archived)?.id;
  if (!accountId) throw new AppError("No account available.", 400);

  const now = new Date();
  const parts = toZonedParts(now);
  const dateLabel = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });

  const next = computeNextFire({
    recurrence: row.recurrence,
    monthlyDay: row.monthlyDay,
    weeklyDow: row.weeklyDow,
    remindAtLocal: row.remindAtLocal,
    from: new Date(now.getTime() + 60_000),
  });

  await db
    .update(commitments)
    .set({
      lastPaidOn: parts.dateKey,
      nextFireAt: next,
      updatedAt: now,
    })
    .where(and(eq(commitments.id, id), eq(commitments.userId, userId)));

  return ledgerService.createTransaction(userId, {
    kind: "expense",
    amount: row.amount,
    title: pub.title,
    note: pub.detail || pub.title,
    category: categoryFromKey(row.categoryKey),
    icon: row.icon,
    paymentMethod: "upi",
    accountId,
    occurredOn: parts.dateKey,
    dateLabel,
    group: dateLabel,
    backdated: false,
  });
}

export async function bumpCommitmentNextFire(
  id: string,
  from: Date,
  row: {
    recurrence: "monthly" | "weekly";
    monthlyDay: number | null;
    weeklyDow: number | null;
    remindAtLocal: string;
  },
) {
  const next = computeNextFire({
    recurrence: row.recurrence,
    monthlyDay: row.monthlyDay,
    weeklyDow: row.weeklyDow,
    remindAtLocal: row.remindAtLocal,
    from: new Date(from.getTime() + 60_000),
  });
  await db
    .update(commitments)
    .set({ nextFireAt: next, updatedAt: new Date() })
    .where(eq(commitments.id, id));
  return next;
}
