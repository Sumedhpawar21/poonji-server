import "dotenv/config";
import { createDecipheriv } from "node:crypto";
import { envConfig } from "../src/config/envConfig.ts";
import postgres from "postgres";
import fs from "node:fs";

const keyFromEnv = Buffer.from(envConfig.piiEncryptionKey, "base64");
const out = {
  keyLen: keyFromEnv.length,
  keyFingerprint: keyFromEnv.subarray(0, 3).toString("hex"),
  pepperLen: envConfig.piiHashPepper.length,
};

const sql = postgres(
  process.env.DATABASE_URL ||
    "postgresql://punji:punji@localhost:5432/punji",
);
const [row] = await sql`select email_cipher from users limit 1`;
const [version, ivB64, tagB64, dataB64] = row.email_cipher.split(":");
try {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyFromEnv,
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  out.decryptOk = true;
  out.emailLooksValid = plain.includes("@");
} catch (e) {
  out.decryptOk = false;
  out.error = e instanceof Error ? e.message : String(e);
}
fs.writeFileSync("S:/dev-cache/pii-check.json", JSON.stringify(out, null, 2));
await sql.end();
process.exit(out.decryptOk ? 0 : 1);
