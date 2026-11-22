import type { userSettings } from "../../db/schema/index.js";
import { decryptPii, encryptPii } from "../../lib/pii/index.js";

export type SettingsRow = typeof userSettings.$inferSelect;

export const DEFAULT_TONE = "Calm & Non-Judgmental";
export const DEFAULT_CURRENCY = "INR (₹) • Indian Rupee";
export const DEFAULT_PAYDAY = 10;

export type PublicSettings = {
  payday: number;
  tone: string;
  currency: string;
  biometric: boolean;
  maskNotifications: boolean;
  useHistory: boolean;
  quietHours: boolean;
  timezone: string;
};

/** @deprecated Facts live in Qdrant; kept empty for ledger activity shape. */
export type PublicFact = {
  id: string;
  title: string;
  body: string;
  source: string;
  status: string;
};

export type SettingsBundle = {
  settings: PublicSettings;
  facts: PublicFact[];
};

export function toPublicSettings(row: SettingsRow): PublicSettings {
  return {
    payday: row.payday,
    tone: decryptPii(row.toneCipher),
    currency: decryptPii(row.currencyCipher),
    biometric: row.biometric,
    maskNotifications: row.maskNotifications,
    useHistory: row.useHistory,
    quietHours: row.quietHours,
    timezone: row.timezone ?? "Asia/Kolkata",
  };
}

export function encryptSettingsLabels(input: { tone: string; currency: string }) {
  return {
    toneCipher: encryptPii(input.tone),
    currencyCipher: encryptPii(input.currency),
  };
}

export function rhythmFactBody(payday: number) {
  return `Payday rhythm anchored to the ${payday}th of each month.`;
}
