import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { envConfig } from "../../config/envConfig.js";
import { AppError } from "../errors/AppError.js";

const ALGO = "aes-256-gcm";
const IV_LENGTH = 12;
const VERSION = "v1";

function encryptionKey() {
  try {
    const key = Buffer.from(envConfig.piiEncryptionKey, "base64");
    if (key.length !== 32) {
      throw new Error("PII_ENCRYPTION_KEY must decode to 32 bytes");
    }
    return key;
  } catch {
    throw new AppError("PII encryption is not configured correctly", 500);
  }
}

function hashKey() {
  return Buffer.from(envConfig.piiHashPepper, "utf8");
}

/** AES-256-GCM. Stored as `v1:<iv_b64>:<tag_b64>:<cipher_b64>`. */
export function encryptPii(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGO, encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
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

export function decryptPii(payload: string): string {
  const [version, ivB64, tagB64, dataB64] = payload.split(":");
  if (version !== VERSION || !ivB64 || !tagB64 || !dataB64) {
    throw new AppError("Invalid encrypted PII payload", 500);
  }

  try {
    const decipher = createDecipheriv(
      ALGO,
      encryptionKey(),
      Buffer.from(ivB64, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new AppError("Failed to decrypt PII", 500);
  }
}

/** Deterministic HMAC for unique lookups (email / google subject). */
export function hashForLookup(value: string): string {
  return createHmac("sha256", hashKey())
    .update(value.trim().toLowerCase())
    .digest("base64url");
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain || !local) return "***";
  const visible = local.slice(0, 1);
  return `${visible}***@${domain}`;
}

export function maskName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "***";
  return parts
    .map((part) => {
      if (part.length <= 2) return `${part[0]}*`;
      return `${part.slice(0, 1)}***${part.slice(-1)}`;
    })
    .join(" ");
}

export function encryptOptional(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return encryptPii(value);
}

export function decryptOptional(value: string | null | undefined): string | null {
  if (value == null || value === "") return null;
  return decryptPii(value);
}
