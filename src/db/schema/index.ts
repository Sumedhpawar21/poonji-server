import {
  boolean,
  date,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * User identity PII is stored encrypted at rest.
 * - `*Hash` columns are HMAC digests for unique lookups (never reversible).
 * - `*Cipher` columns are AES-256-GCM payloads (`v1:iv:tag:cipher`).
 */
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  googleIdHash: text("google_id_hash").notNull().unique(),
  googleIdCipher: text("google_id_cipher").notNull(),
  emailHash: text("email_hash").notNull().unique(),
  emailCipher: text("email_cipher").notNull(),
  nameCipher: text("name_cipher"),
  avatarUrlCipher: text("avatar_url_cipher"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const txKindEnum = pgEnum("tx_kind", ["expense", "income", "transfer"]);
export const paymentMethodEnum = pgEnum("payment_method", [
  "upi",
  "cash",
  "card",
  "netbanking",
  "wallet",
  "other",
]);

/**
 * Account name/detail/last may contain financial identity — encrypt at rest.
 * Amounts and flags stay cleartext.
 */
export const accounts = pgTable("accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  nameCipher: text("name_cipher").notNull(),
  role: text("role").notNull(),
  detailCipher: text("detail_cipher").notNull(),
  icon: text("icon").notNull(),
  opening: doublePrecision("opening").notNull().default(0),
  balance: doublePrecision("balance").notNull().default(0),
  started: text("started").notNull(),
  lastCipher: text("last_cipher").notNull(),
  archived: boolean("archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * Title/note are free-text PII — encrypt at rest.
 * Owner-facing GET decrypts for the signed-in user.
 */
export const transactions = pgTable("transactions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: txKindEnum("kind").notNull(),
  titleCipher: text("title_cipher").notNull(),
  noteCipher: text("note_cipher").notNull(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  toAccountId: uuid("to_account_id").references(() => accounts.id, {
    onDelete: "restrict",
  }),
  amount: doublePrecision("amount").notNull(),
  category: text("category").notNull(),
  icon: text("icon").notNull(),
  paymentMethod: paymentMethodEnum("payment_method").notNull().default("upi"),
  occurredOn: date("occurred_on").notNull(),
  dateLabel: text("date_label").notNull(),
  groupLabel: text("group_label").notNull(),
  timeLabel: text("time_label").notNull(),
  backdated: boolean("backdated").notNull().default(false),
  badge: text("badge"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * Goal free-text fields may contain PII — encrypt at rest.
 * Amounts and pause flag stay cleartext.
 */
export const goals = pgTable("goals", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  titleCipher: text("title_cipher").notNull(),
  subtitleCipher: text("subtitle_cipher"),
  icon: text("icon").notNull().default("flag"),
  heldInCipher: text("held_in_cipher").notNull(),
  saved: doublePrecision("saved").notNull().default(0),
  target: doublePrecision("target").notNull(),
  cadenceCipher: text("cadence_cipher").notNull(),
  finishCipher: text("finish_cipher").notNull(),
  paused: boolean("paused").notNull().default(false),
  queuedCipher: text("queued_cipher"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * Per-user prefs for Settings. Flags/payday stay cleartext;
 * free-text tone/currency labels are encrypted (may embed identity).
 */
export const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  payday: integer("payday").notNull().default(10),
  toneCipher: text("tone_cipher").notNull(),
  currencyCipher: text("currency_cipher").notNull(),
  biometric: boolean("biometric").notNull().default(false),
  maskNotifications: boolean("mask_notifications").notNull().default(true),
  useHistory: boolean("use_history").notNull().default(true),
  quietHours: boolean("quiet_hours").notNull().default(true),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const devicePlatformEnum = pgEnum("device_platform", ["android", "ios"]);

/** FCM device tokens — opaque; not PII beyond device binding. */
export const deviceTokens = pgTable("device_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull(),
  platform: devicePlatformEnum("platform").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const commitmentRecurrenceEnum = pgEnum("commitment_recurrence", [
  "monthly",
  "weekly",
]);

export const commitmentStatusEnum = pgEnum("commitment_status", [
  "active",
  "paused",
]);

/**
 * Explicit recurring payments (rent / SIP). Title/detail encrypted.
 */
export const commitments = pgTable("commitments", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  titleCipher: text("title_cipher").notNull(),
  detailCipher: text("detail_cipher"),
  amount: doublePrecision("amount").notNull(),
  icon: text("icon").notNull().default("event"),
  categoryKey: text("category_key").notNull().default("bills"),
  recurrence: commitmentRecurrenceEnum("recurrence").notNull().default("monthly"),
  monthlyDay: integer("monthly_day"),
  weeklyDow: integer("weekly_dow"),
  remindAtLocal: text("remind_at_local").notNull().default("09:00"),
  status: commitmentStatusEnum("status").notNull().default("active"),
  accountId: uuid("account_id").references(() => accounts.id, {
    onDelete: "set null",
  }),
  nextFireAt: timestamp("next_fire_at", { withTimezone: true }),
  lastPaidOn: date("last_paid_on"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const habitSourceEnum = pgEnum("habit_source", [
  "detected",
  "ask",
  "user",
]);

/**
 * Lifestyle habit windows (train ticket mornings). Label/prompt encrypted.
 */
export const habits = pgTable("habits", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  labelCipher: text("label_cipher").notNull(),
  typicalAmount: doublePrecision("typical_amount").notNull(),
  amountSlop: doublePrecision("amount_slop").notNull().default(5),
  categoryKey: text("category_key").notNull().default("other"),
  icon: text("icon").notNull().default("notifications"),
  dowMask: integer("dow_mask").notNull().default(62),
  localStart: text("local_start").notNull(),
  localEnd: text("local_end").notNull(),
  source: habitSourceEnum("source").notNull().default("detected"),
  enabled: boolean("enabled").notNull().default(false),
  suggestPromptCipher: text("suggest_prompt_cipher"),
  fingerprint: text("fingerprint").notNull(),
  nextFireAt: timestamp("next_fire_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const noticeGroupEnum = pgEnum("notice_group", [
  "bills",
  "cycle",
  "system",
]);

/**
 * In-app Reminders inbox. Title/body encrypted (may contain PII / amounts).
 */
export const notices = pgTable("notices", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  group: noticeGroupEnum("group").notNull(),
  titleCipher: text("title_cipher").notNull(),
  bodyCipher: text("body_cipher").notNull(),
  icon: text("icon").notNull().default("notifications"),
  unread: boolean("unread").notNull().default(true),
  commitmentId: uuid("commitment_id").references(() => commitments.id, {
    onDelete: "set null",
  }),
  habitId: uuid("habit_id").references(() => habits.id, {
    onDelete: "set null",
  }),
  deepLink: text("deep_link"),
  occurrenceKey: text("occurrence_key").notNull(),
  pushedAt: timestamp("pushed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const askRoleEnum = pgEnum("ask_role", ["user", "assistant", "system"]);

/**
 * Ask chat transcript — free-text encrypted at rest.
 * Structured cards keep amounts cleartext; free-text notes stay in cipher fields.
 */
export const askMessages = pgTable("ask_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: askRoleEnum("role").notNull(),
  textCipher: text("text_cipher").notNull(),
  cardKind: text("card_kind"),
  cardPayload: jsonb("card_payload"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * Category budgets — name may be free-text; encrypt. Amounts cleartext.
 * `spent` is recomputed from ledger expenses (not trusted from client).
 */
export const budgets = pgTable("budgets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  nameCipher: text("name_cipher").notNull(),
  categoryKey: text("category_key").notNull(),
  icon: text("icon").notNull().default("pie-chart"),
  limitAmount: doublePrecision("limit_amount").notNull(),
  noteCipher: text("note_cipher"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
