import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { deviceTokens, notices } from "../../db/schema/index.js";
import { AppError } from "../../lib/errors/AppError.js";
import { sendFcmToTokens } from "../../lib/notifications/fcm.js";
import { getSettingsBundle } from "../settings/settings.service.js";
import type {
  RegisterDeviceTokenBody,
  TestSendBody,
} from "./notifications.validation.js";
import {
  encryptNoticeFields,
  toPublicNotice,
  type PublicNotice,
} from "./notifications.utils.js";

export async function registerDeviceToken(
  userId: string,
  input: RegisterDeviceTokenBody,
) {
  const token = input.token.trim();
  const existing = await db
    .select()
    .from(deviceTokens)
    .where(eq(deviceTokens.token, token))
    .limit(1);

  if (existing[0]) {
    await db
      .update(deviceTokens)
      .set({
        userId,
        platform: input.platform,
        updatedAt: new Date(),
      })
      .where(eq(deviceTokens.id, existing[0].id));
  } else {
    await db.insert(deviceTokens).values({
      userId,
      token,
      platform: input.platform,
    });
  }

  return { ok: true as const };
}

export async function listDeviceTokens(userId: string) {
  return db
    .select()
    .from(deviceTokens)
    .where(eq(deviceTokens.userId, userId));
}

export async function removeStaleTokens(tokens: string[]) {
  for (const token of tokens) {
    await db.delete(deviceTokens).where(eq(deviceTokens.token, token));
  }
}

export async function listNotices(userId: string): Promise<PublicNotice[]> {
  const rows = await db
    .select()
    .from(notices)
    .where(eq(notices.userId, userId))
    .orderBy(desc(notices.createdAt))
    .limit(100);
  return rows.map(toPublicNotice);
}

export async function countUnreadNotices(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notices)
    .where(and(eq(notices.userId, userId), eq(notices.unread, true)));
  return row?.count ?? 0;
}

export async function markNoticeRead(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(notices)
    .where(and(eq(notices.id, id), eq(notices.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Notice not found.", 404);
  await db
    .update(notices)
    .set({ unread: false })
    .where(and(eq(notices.id, id), eq(notices.userId, userId)));
  return listNotices(userId);
}

export async function markAllNoticesRead(userId: string) {
  await db
    .update(notices)
    .set({ unread: false })
    .where(and(eq(notices.userId, userId), eq(notices.unread, true)));
  return listNotices(userId);
}

export async function createNotice(input: {
  userId: string;
  group: "bills" | "cycle" | "system";
  title: string;
  body: string;
  icon?: string;
  commitmentId?: string | null;
  habitId?: string | null;
  deepLink?: string | null;
  occurrenceKey: string;
}) {
  const existing = await db
    .select({ id: notices.id })
    .from(notices)
    .where(
      and(
        eq(notices.userId, input.userId),
        eq(notices.occurrenceKey, input.occurrenceKey),
      ),
    )
    .limit(1);
  if (existing[0]) return existing[0];

  const [row] = await db
    .insert(notices)
    .values({
      userId: input.userId,
      group: input.group,
      ...encryptNoticeFields({ title: input.title, body: input.body }),
      icon: input.icon ?? "notifications",
      commitmentId: input.commitmentId ?? null,
      habitId: input.habitId ?? null,
      deepLink: input.deepLink ?? null,
      occurrenceKey: input.occurrenceKey,
    })
    .returning({ id: notices.id });
  return row;
}

export async function markNoticePushed(noticeId: string) {
  await db
    .update(notices)
    .set({ pushedAt: new Date() })
    .where(eq(notices.id, noticeId));
}

export async function pushToUser(
  userId: string,
  payload: { title: string; body: string; data?: Record<string, string> },
) {
  const tokens = await listDeviceTokens(userId);
  const result = await sendFcmToTokens(
    tokens.map((t) => t.token),
    payload,
  );
  if (result.failed.length > 0) {
    await removeStaleTokens(result.failed);
  }
  return result;
}

export async function testSend(userId: string, input: TestSendBody) {
  const settings = await getSettingsBundle(userId);
  const title = input?.title?.trim() || "Poonji test";
  const body =
    input?.body?.trim() ||
    (settings.settings.maskNotifications
      ? "Test alert — amounts masked on lock screen."
      : "Test alert from Poonji.");

  const notice = await createNotice({
    userId,
    group: "system",
    title,
    body,
    icon: "notifications",
    occurrenceKey: `test:${userId}:${Date.now()}`,
    deepLink: "poonji://nudge/test",
  });

  const push = await pushToUser(userId, {
    title,
    body,
    data: {
      noticeId: notice?.id ?? "",
      deepLink: `poonji://nudge/${notice?.id ?? "test"}`,
    },
  });
  if (notice?.id && push.sent > 0) {
    await markNoticePushed(notice.id);
  }

  return {
    noticeId: notice?.id,
    sent: push.sent,
    failed: push.failed.length,
  };
}

export async function getNoticeForUser(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(notices)
    .where(and(eq(notices.id, id), eq(notices.userId, userId)))
    .limit(1);
  if (!row) throw new AppError("Notice not found.", 404);
  return toPublicNotice(row);
}
