import { and, eq, gte } from "drizzle-orm";
import { db } from "../../db/index.js";
import { habits, transactions, users } from "../../db/schema/index.js";
import logger from "../../config/logger.js";
import { decryptPii } from "../../lib/pii/index.js";
import {
  WEEKDAY_MASK,
  dowBit,
  nextHabitFire,
  toZonedParts,
} from "../../lib/schedule/time.js";
import { habitProposeCopy } from "../../lib/notifications/copy.js";
import {
  amountBand,
  encryptHabitFields,
  habitFingerprint,
  normalizeTitle,
  timeBucket,
} from "./habits.utils.js";

type ClusterHit = {
  title: string;
  amount: number;
  category: string;
  icon: string;
  hour: number;
  minute: number;
  dow: number;
  dateKey: string;
};

/**
 * Nightly detector: cluster last 14d expenses per user → proposed habits.
 */
export async function detectHabitsForAllUsers() {
  const allUsers = await db.select({ id: users.id }).from(users);
  let proposed = 0;
  for (const user of allUsers) {
    try {
      proposed += await detectHabitsForUser(user.id);
    } catch (error) {
      logger.warn("Habit detect failed for user", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }
  return { users: allUsers.length, proposed };
}

export async function detectHabitsForUser(userId: string) {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 14);
  const sinceKey = since.toISOString().slice(0, 10);

  const rows = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.kind, "expense"),
        gte(transactions.occurredOn, sinceKey),
      ),
    );

  const hits: ClusterHit[] = [];
  for (const row of rows) {
    const title = decryptPii(row.titleCipher);
    const created = row.createdAt;
    // Prefer occurred date + created clock as proxy for local time
    const parts = toZonedParts(created);
    hits.push({
      title,
      amount: row.amount,
      category: row.category,
      icon: row.icon,
      hour: parts.hour,
      minute: parts.minute,
      dow: parts.dow,
      dateKey: row.occurredOn,
    });
  }

  type Bucket = {
    fingerprint: string;
    textKey: string;
    band: number;
    bucket: string;
    hits: ClusterHit[];
  };
  const buckets = new Map<string, Bucket>();

  for (const hit of hits) {
    const textKey = normalizeTitle(hit.title) || normalizeTitle(hit.category);
    if (!textKey) continue;
    const band = amountBand(hit.amount);
    const bucket = timeBucket(hit.hour, hit.minute);
    const fp = habitFingerprint({ textKey, amountBand: band, timeBucket: bucket });
    const existing = buckets.get(fp);
    if (existing) existing.hits.push(hit);
    else
      buckets.set(fp, {
        fingerprint: fp,
        textKey,
        band,
        bucket,
        hits: [hit],
      });
  }

  let created = 0;
  for (const bucket of buckets.values()) {
    const distinctDays = new Set(bucket.hits.map((h) => h.dateKey));
    if (bucket.hits.length < 3 || distinctDays.size < 3) continue;

    const amounts = bucket.hits.map((h) => h.amount).sort((a, b) => a - b);
    const median = amounts[Math.floor(amounts.length / 2)] ?? bucket.band;
    const mins = bucket.hits.map((h) => h.hour * 60 + h.minute);
    const minM = Math.min(...mins);
    const maxM = Math.max(...mins);
    const pad = 15;
    const startM = Math.max(0, minM - pad);
    const endM = Math.min(24 * 60 - 1, maxM + pad);
    const localStart = `${String(Math.floor(startM / 60)).padStart(2, "0")}:${String(startM % 60).padStart(2, "0")}`;
    const localEnd = `${String(Math.floor(endM / 60)).padStart(2, "0")}:${String(endM % 60).padStart(2, "0")}`;

    let dowMask = 0;
    for (const h of bucket.hits) dowMask |= dowBit(h.dow);
    if (dowMask === 0) dowMask = WEEKDAY_MASK;

    const label =
      bucket.hits[0]?.title.trim() ||
      bucket.textKey.replace(/\b\w/g, (c) => c.toUpperCase());
    const icon = bucket.hits[0]?.icon || "notifications";
    const categoryKey = categoryToKey(bucket.hits[0]?.category ?? "Other");
    const prompt = habitProposeCopy(label, localStart).body;

    const [existing] = await db
      .select()
      .from(habits)
      .where(
        and(eq(habits.userId, userId), eq(habits.fingerprint, bucket.fingerprint)),
      )
      .limit(1);

    if (existing) {
      await db
        .update(habits)
        .set({
          typicalAmount: median,
          localStart,
          localEnd,
          dowMask,
          updatedAt: new Date(),
        })
        .where(eq(habits.id, existing.id));
      continue;
    }

    await db.insert(habits).values({
      userId,
      ...encryptHabitFields({ label, suggestPrompt: prompt }),
      typicalAmount: Math.round(median * 100) / 100,
      amountSlop: 5,
      categoryKey,
      icon,
      dowMask,
      localStart,
      localEnd,
      source: "detected",
      enabled: false,
      fingerprint: bucket.fingerprint,
      nextFireAt: null,
    });
    created += 1;
  }

  return created;
}

function categoryToKey(category: string) {
  const map: Record<string, string> = {
    "Food & Dining": "food",
    "Work & Coffee": "food",
    Groceries: "shopping",
    "Transport / Commute": "commute",
    Commute: "commute",
    "Shopping & Personal": "shopping",
    Bills: "bills",
  };
  return map[category] ?? "other";
}

export async function setHabitNextFire(habitId: string, dowMask: number, localStart: string) {
  const next = nextHabitFire(new Date(), dowMask, localStart);
  await db
    .update(habits)
    .set({ nextFireAt: next, updatedAt: new Date() })
    .where(eq(habits.id, habitId));
  return next;
}
