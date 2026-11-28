import { eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { userSettings } from "../../db/schema/index.js";
import { AppError } from "../../lib/errors/AppError.js";
import { upsertMemories } from "../../lib/memory/qdrant.store.js";
import type { PatchSettingsBody } from "./settings.validation.js";
import {
  DEFAULT_CURRENCY,
  DEFAULT_PAYDAY,
  DEFAULT_TONE,
  encryptSettingsLabels,
  rhythmFactBody,
  toPublicSettings,
  type SettingsBundle,
} from "./settings.utils.js";

async function ensureSettings(userId: string) {
  const [existing] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  if (existing) return existing;

  const labels = encryptSettingsLabels({
    tone: DEFAULT_TONE,
    currency: DEFAULT_CURRENCY,
  });

  const [created] = await db
    .insert(userSettings)
    .values({
      userId,
      payday: DEFAULT_PAYDAY,
      ...labels,
      biometric: false,
      maskNotifications: true,
      useHistory: true,
      quietHours: true,
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const [row] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  if (!row) throw new AppError("Could not load settings.", 500);
  return row;
}

export async function getSettingsBundle(userId: string): Promise<SettingsBundle> {
  const row = await ensureSettings(userId);
  return { settings: toPublicSettings(row), facts: [] };
}

export async function patchSettings(
  userId: string,
  input: PatchSettingsBody,
): Promise<SettingsBundle> {
  const row = await ensureSettings(userId);
  const current = toPublicSettings(row);

  const nextPayday = input.payday ?? current.payday;
  const nextTone = input.tone?.trim() || current.tone;
  const nextCurrency = input.currency?.trim() || current.currency;
  const toggles = {
    biometric: current.biometric,
    maskNotifications: current.maskNotifications,
    useHistory: current.useHistory,
    quietHours: current.quietHours,
  };
  if (input.toggle) {
    toggles[input.toggle] = !toggles[input.toggle];
  }

  const labels = encryptSettingsLabels({
    tone: nextTone,
    currency: nextCurrency,
  });

  await db
    .update(userSettings)
    .set({
      payday: nextPayday,
      ...labels,
      biometric: toggles.biometric,
      maskNotifications: toggles.maskNotifications,
      useHistory: toggles.useHistory,
      quietHours: toggles.quietHours,
      updatedAt: new Date(),
    })
    .where(eq(userSettings.userId, userId));

  if (input.payday !== undefined && input.payday !== current.payday) {
    await upsertMemories(userId, [
      {
        text: rhythmFactBody(nextPayday),
        kind: "rhythm",
        source: "settings",
      },
    ]).catch(() => undefined);
  }

  return getSettingsBundle(userId);
}
