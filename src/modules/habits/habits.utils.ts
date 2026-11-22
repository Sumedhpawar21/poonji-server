import type { habits } from "../../db/schema/index.js";
import {
  decryptOptional,
  decryptPii,
  encryptOptional,
  encryptPii,
} from "../../lib/pii/index.js";

export type HabitRow = typeof habits.$inferSelect;

export type PublicHabit = {
  id: string;
  label: string;
  typicalAmount: number;
  amountSlop: number;
  categoryKey: string;
  icon: string;
  dowMask: number;
  localStart: string;
  localEnd: string;
  source: "detected" | "ask" | "user";
  enabled: boolean;
  suggestPrompt?: string;
  nextFireAt?: string;
};

export function encryptHabitFields(input: {
  label: string;
  suggestPrompt?: string | null;
}) {
  return {
    labelCipher: encryptPii(input.label),
    suggestPromptCipher: encryptOptional(input.suggestPrompt ?? null),
  };
}

export function toPublicHabit(row: HabitRow): PublicHabit {
  return {
    id: row.id,
    label: decryptPii(row.labelCipher),
    typicalAmount: row.typicalAmount,
    amountSlop: row.amountSlop,
    categoryKey: row.categoryKey,
    icon: row.icon,
    dowMask: row.dowMask,
    localStart: row.localStart,
    localEnd: row.localEnd,
    source: row.source,
    enabled: row.enabled,
    suggestPrompt: decryptOptional(row.suggestPromptCipher) ?? undefined,
    nextFireAt: row.nextFireAt?.toISOString(),
  };
}

export function normalizeTitle(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function amountBand(amount: number, slop = 5) {
  const step = Math.max(slop, 5);
  return Math.round(amount / step) * step;
}

export function timeBucket(hour: number, minute: number, bucketMinutes = 30) {
  const total = hour * 60 + minute;
  const bucket = Math.floor(total / bucketMinutes) * bucketMinutes;
  const h = Math.floor(bucket / 60);
  const m = bucket % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function habitFingerprint(parts: {
  textKey: string;
  amountBand: number;
  timeBucket: string;
}) {
  return `${parts.textKey}|${parts.amountBand}|${parts.timeBucket}`;
}
