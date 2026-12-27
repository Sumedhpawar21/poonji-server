import dotenv from "dotenv";

dotenv.config();

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export const envConfig = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || "development",
  logLevel: process.env.LOG_LEVEL || "http",
  shutdownTimeoutMs: Number(process.env.SHUTDOWN_TIMEOUT_MS) || 10_000,
  databaseUrl:
    process.env.DATABASE_URL ||
    "postgresql://punji:punji@localhost:5432/punji",
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  jwtSecret: required(
    "JWT_SECRET",
    "dev-only-change-me-punji-jwt-secret-32chars",
  ),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  googleClientIdWeb:
    process.env.GOOGLE_CLIENT_ID_WEB?.trim() ||
    "replace-me.apps.googleusercontent.com",
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || "",
  googleRedirectUri:
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    "http://localhost:3000/auth/google/callback",
  /** Base64-encoded 32-byte key for AES-256-GCM PII encryption. */
  piiEncryptionKey: required(
    "PII_ENCRYPTION_KEY",
    // Dev-only fallback (exactly 32 bytes). Replace in real deployments.
    Buffer.from("punji-dev-pii-encryption-key-32b").toString("base64"),
  ),
  /** Pepper for HMAC lookup hashes (email / google subject). */
  piiHashPepper: required(
    "PII_HASH_PEPPER",
    "punji-dev-pii-hash-pepper-change-me",
  ),
  /** OpenAI key for Ask agent + embeddings. Optional at boot; Ask returns 503 if missing. */
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || "",
  askModel: process.env.ASK_MODEL?.trim() || "gpt-6-luna",
  openaiEmbeddingModel:
    process.env.OPENAI_EMBEDDING_MODEL?.trim() || "text-embedding-3-small",
  qdrantUrl: process.env.QDRANT_URL?.trim() || "http://localhost:6333",
  qdrantApiKey: process.env.QDRANT_API_KEY?.trim() || "",
  qdrantCollection:
    process.env.QDRANT_COLLECTION?.trim() || "poonji_memories",
  /** Firebase service account JSON string (single line) for FCM. */
  firebaseServiceAccountJson:
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || "",
  /** Or path to service account file (GOOGLE_APPLICATION_CREDENTIALS). */
  googleApplicationCredentials:
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || "",
  /** When false, node-cron jobs are not registered. */
  cronEnabled: process.env.CRON_ENABLED?.trim() !== "false",
} as const;
