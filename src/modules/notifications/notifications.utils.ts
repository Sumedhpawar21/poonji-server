import type { notices } from "../../db/schema/index.js";
import { decryptPii, encryptPii } from "../../lib/pii/index.js";

export type NoticeRow = typeof notices.$inferSelect;

export type PublicNotice = {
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

export function toPublicNotice(row: NoticeRow): PublicNotice {
  const created = row.createdAt;
  const time = created.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });
  return {
    id: row.id,
    group: row.group,
    title: decryptPii(row.titleCipher),
    body: decryptPii(row.bodyCipher),
    icon: row.icon,
    time,
    unread: row.unread,
    commitmentId: row.commitmentId ?? undefined,
    habitId: row.habitId ?? undefined,
    deepLink: row.deepLink ?? undefined,
  };
}

export function encryptNoticeFields(input: { title: string; body: string }) {
  return {
    titleCipher: encryptPii(input.title),
    bodyCipher: encryptPii(input.body),
  };
}
