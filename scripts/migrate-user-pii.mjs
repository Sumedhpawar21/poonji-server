/**
 * One-shot migration: plaintext users → encrypted PII columns.
 * Safe to re-run: skips rows that already have email_cipher.
 */
import "dotenv/config";
import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import postgres from "postgres";

const ALGO = "aes-256-gcm";
const IV_LENGTH = 12;
const VERSION = "v1";

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const encryptionKey = Buffer.from(
  required(
    "PII_ENCRYPTION_KEY",
    Buffer.from("punji-dev-pii-encryption-key!!").toString("base64"),
  ),
  "base64",
);
if (encryptionKey.length !== 32) {
  throw new Error("PII_ENCRYPTION_KEY must decode to 32 bytes");
}

const hashPepper = required(
  "PII_HASH_PEPPER",
  "punji-dev-pii-hash-pepper-change-me",
);

function encryptPii(plaintext) {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGO, encryptionKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(":");
}

function hashForLookup(value) {
  return createHmac("sha256", Buffer.from(hashPepper, "utf8"))
    .update(String(value).trim().toLowerCase())
    .digest("base64url");
}

const sql = postgres(
  process.env.DATABASE_URL ||
    "postgresql://punji:punji@localhost:5432/punji",
);

async function columnExists(table, column) {
  const rows = await sql`
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = ${table}
      and column_name = ${column}
    limit 1
  `;
  return rows.length > 0;
}

async function main() {
  const hasLegacyEmail = await columnExists("users", "email");
  const hasEmailCipher = await columnExists("users", "email_cipher");

  if (!hasLegacyEmail && hasEmailCipher) {
    console.log("Users table already on encrypted schema. Nothing to do.");
    await sql.end();
    return;
  }

  if (!hasLegacyEmail) {
    throw new Error("Unexpected users table shape — neither email nor email_cipher found");
  }

  console.log("Adding encrypted columns (if missing)...");
  await sql.unsafe(`
    alter table users add column if not exists google_id_hash text;
    alter table users add column if not exists google_id_cipher text;
    alter table users add column if not exists email_hash text;
    alter table users add column if not exists email_cipher text;
    alter table users add column if not exists name_cipher text;
    alter table users add column if not exists avatar_url_cipher text;
  `);

  const rows = await sql`
    select id, google_id, email, name, avatar_url
    from users
    where email_cipher is null
  `;

  console.log(`Encrypting ${rows.length} user row(s)...`);
  for (const row of rows) {
    await sql`
      update users
      set
        google_id_hash = ${hashForLookup(row.google_id)},
        google_id_cipher = ${encryptPii(row.google_id)},
        email_hash = ${hashForLookup(row.email)},
        email_cipher = ${encryptPii(row.email)},
        name_cipher = ${row.name ? encryptPii(row.name) : null},
        avatar_url_cipher = ${row.avatar_url ? encryptPii(row.avatar_url) : null},
        updated_at = now()
      where id = ${row.id}
    `;
  }

  console.log("Enforcing NOT NULL + unique indexes on hash columns...");
  await sql.unsafe(`
    alter table users alter column google_id_hash set not null;
    alter table users alter column google_id_cipher set not null;
    alter table users alter column email_hash set not null;
    alter table users alter column email_cipher set not null;
  `);

  await sql.unsafe(`
    do $$ begin
      if not exists (
        select 1 from pg_constraint where conname = 'users_google_id_hash_unique'
      ) then
        alter table users add constraint users_google_id_hash_unique unique (google_id_hash);
      end if;
      if not exists (
        select 1 from pg_constraint where conname = 'users_email_hash_unique'
      ) then
        alter table users add constraint users_email_hash_unique unique (email_hash);
      end if;
    end $$;
  `);

  console.log("Dropping plaintext PII columns...");
  await sql.unsafe(`
    alter table users drop column if exists google_id;
    alter table users drop column if exists email;
    alter table users drop column if exists name;
    alter table users drop column if exists avatar_url;
  `);

  console.log("PII migration complete.");
  await sql.end();
}

main().catch(async (error) => {
  console.error(error);
  await sql.end({ timeout: 2 }).catch(() => undefined);
  process.exit(1);
});
