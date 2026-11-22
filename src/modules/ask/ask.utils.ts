import { and, desc, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { askMessages } from "../../db/schema/index.js";
import { decryptPii, encryptPii } from "../../lib/pii/index.js";
import type { AskBlock, AskReply } from "./ask.blocks.js";

export type PublicAskMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  blocks?: AskBlock[];
  createdAt: string;
};

export function toPublicAskMessage(
  row: typeof askMessages.$inferSelect,
): PublicAskMessage {
  const blocks = Array.isArray(row.cardPayload)
    ? (row.cardPayload as AskBlock[])
    : undefined;
  return {
    id: row.id,
    role: row.role,
    text: decryptPii(row.textCipher),
    blocks,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listAskMessages(
  userId: string,
  limit = 80,
): Promise<PublicAskMessage[]> {
  const rows = await db
    .select()
    .from(askMessages)
    .where(eq(askMessages.userId, userId))
    .orderBy(desc(askMessages.createdAt))
    .limit(limit);
  return rows.reverse().map(toPublicAskMessage);
}

export async function insertAskMessage(input: {
  userId: string;
  role: "user" | "assistant" | "system";
  text: string;
  blocks?: AskBlock[];
}) {
  const [row] = await db
    .insert(askMessages)
    .values({
      userId: input.userId,
      role: input.role,
      textCipher: encryptPii(input.text),
      cardKind: input.blocks?.length ? "blocks" : null,
      cardPayload: input.blocks ?? null,
    })
    .returning();
  return toPublicAskMessage(row);
}

export async function clearAskMessages(userId: string) {
  await db.delete(askMessages).where(eq(askMessages.userId, userId));
}

export async function getAskMessage(
  userId: string,
  id: string,
): Promise<PublicAskMessage | null> {
  const [row] = await db
    .select()
    .from(askMessages)
    .where(and(eq(askMessages.id, id), eq(askMessages.userId, userId)))
    .limit(1);
  if (!row) return null;
  return toPublicAskMessage(row);
}

export function replyToPublic(reply: AskReply): Pick<
  PublicAskMessage,
  "text" | "blocks"
> {
  return { text: reply.plainText, blocks: reply.blocks };
}
