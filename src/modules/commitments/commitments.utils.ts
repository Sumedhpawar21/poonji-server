import type { commitments } from "../../db/schema/index.js";
import { decryptOptional, decryptPii, encryptOptional, encryptPii } from "../../lib/pii/index.js";
import { formatWhenLabel } from "../../lib/schedule/time.js";

export type CommitmentRow = typeof commitments.$inferSelect;

export type PublicCommitment = {
  id: string;
  title: string;
  detail: string;
  amount: number;
  when: string;
  icon: string;
  status: "due" | "scheduled" | "paid";
  upcoming: boolean;
  recurrence: "monthly" | "weekly";
  monthlyDay?: number;
  weeklyDow?: number;
  remindAtLocal: string;
  categoryKey: string;
  accountId?: string;
  nextFireAt?: string;
};

export function encryptCommitmentFields(input: {
  title: string;
  detail?: string | null;
}) {
  return {
    titleCipher: encryptPii(input.title),
    detailCipher: encryptOptional(input.detail ?? null),
  };
}

export function toPublicCommitment(row: CommitmentRow): PublicCommitment {
  const title = decryptPii(row.titleCipher);
  const detail = decryptOptional(row.detailCipher) ?? "";
  const next = row.nextFireAt;
  const now = Date.now();
  const dueSoon =
    row.status === "active" &&
    next != null &&
    next.getTime() - now < 3 * 24 * 60 * 60 * 1000;
  const overdue =
    row.status === "active" && next != null && next.getTime() <= now;

  let status: PublicCommitment["status"] = "scheduled";
  if (row.lastPaidOn) {
    // paid this cycle if lastPaidOn is on/after previous expected — keep simple
    const paidTodayish = true;
    if (paidTodayish && next && next.getTime() > now + 12 * 60 * 60 * 1000) {
      status = "paid";
    }
  }
  if (overdue || dueSoon) status = overdue ? "due" : "due";
  if (row.status === "paused") status = "scheduled";

  return {
    id: row.id,
    title,
    detail,
    amount: row.amount,
    when: formatWhenLabel({
      recurrence: row.recurrence,
      monthlyDay: row.monthlyDay,
      weeklyDow: row.weeklyDow,
      remindAtLocal: row.remindAtLocal,
    }),
    icon: row.icon,
    status: overdue ? "due" : status === "paid" ? "paid" : dueSoon ? "due" : "scheduled",
    upcoming: row.status === "active",
    recurrence: row.recurrence,
    monthlyDay: row.monthlyDay ?? undefined,
    weeklyDow: row.weeklyDow ?? undefined,
    remindAtLocal: row.remindAtLocal,
    categoryKey: row.categoryKey,
    accountId: row.accountId ?? undefined,
    nextFireAt: row.nextFireAt?.toISOString(),
  };
}
