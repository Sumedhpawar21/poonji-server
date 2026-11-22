import { and, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { habits, transactions } from "../../db/schema/index.js";
import { AppError } from "../../lib/errors/AppError.js";
import { decryptPii } from "../../lib/pii/index.js";
import {
  nextHabitFire,
  toZonedParts,
  WEEKDAY_MASK,
} from "../../lib/schedule/time.js";
import { setHabitNextFire } from "./habits.detect.js";
import type { CreateHabitBody } from "./habits.validation.js";
import {
  amountBand,
  encryptHabitFields,
  habitFingerprint,
  normalizeTitle,
  timeBucket,
  toPublicHabit,
  type PublicHabit,
} from "./habits.utils.js";
import { parseHm } from "../../lib/schedule/time.js";

export async function listHabits(userId: string): Promise<PublicHabit[]> {
  const rows = await db.select().from(habits).where(eq(habits.userId, userId));
  return rows.map(toPublicHabit);
}

export async function createHabit(
  userId: string,
  input: CreateHabitBody,
): Promise<PublicHabit[]> {
  const label = input.label.trim();
  const enabled = input.enabled ?? true;
  const dowMask = input.dowMask ?? WEEKDAY_MASK;
  const { hour, minute } = parseHm(input.localStart);
  const fp = habitFingerprint({
    textKey: normalizeTitle(label),
    amountBand: amountBand(input.typicalAmount),
    timeBucket: timeBucket(hour, minute),
  });

  const nextFireAt = enabled
    ? nextHabitFire(new Date(), dowMask, input.localStart)
    : null;

  await db.insert(habits).values({
    userId,
    ...encryptHabitFields({
      label,
      suggestPrompt: `Bhai ${label} ho gaya?`,
    }),
    typicalAmount: Math.round(input.typicalAmount * 100) / 100,
    amountSlop: input.amountSlop ?? 5,
    categoryKey: input.categoryKey ?? "other",
    icon: input.icon ?? "notifications",
    dowMask,
    localStart: input.localStart,
    localEnd: input.localEnd,
    source: "user",
    enabled,
    fingerprint: fp,
    nextFireAt,
  });

  return listHabits(userId);
}

export async function confirmHabit(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(habits)
    .where(and(eq(habits.id, id), eq(habits.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Habit not found.", 404);

  await db
    .update(habits)
    .set({ enabled: true, updatedAt: new Date() })
    .where(eq(habits.id, id));
  await setHabitNextFire(id, row.dowMask, row.localStart);
  return listHabits(userId);
}

export async function dismissHabit(userId: string, id: string) {
  const result = await db
    .delete(habits)
    .where(and(eq(habits.id, id), eq(habits.userId, userId)))
    .returning({ id: habits.id });
  if (result.length === 0) throw new AppError("Habit not found.", 404);
  return listHabits(userId);
}

export async function pauseHabit(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(habits)
    .where(and(eq(habits.id, id), eq(habits.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Habit not found.", 404);
  await db
    .update(habits)
    .set({
      enabled: false,
      nextFireAt: null,
      updatedAt: new Date(),
    })
    .where(eq(habits.id, id));
  return listHabits(userId);
}

/** True if user already logged a matching expense today. */
export async function habitAlreadyLoggedToday(
  userId: string,
  habit: {
    labelCipher: string;
    typicalAmount: number;
    amountSlop: number;
  },
) {
  const today = toZonedParts(new Date()).dateKey;
  const label = normalizeTitle(decryptPii(habit.labelCipher));
  const rows = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        eq(transactions.occurredOn, today),
      ),
    );

  for (const row of rows) {
    const title = normalizeTitle(decryptPii(row.titleCipher));
    const amountOk =
      Math.abs(row.amount - habit.typicalAmount) <= habit.amountSlop + 0.01;
    const titleOk =
      title.includes(label) || label.includes(title) || title === label;
    if (amountOk && titleOk) return true;
  }
  return false;
}

export async function bumpHabitNextFire(
  id: string,
  dowMask: number,
  localStart: string,
) {
  return setHabitNextFire(id, dowMask, localStart);
}
