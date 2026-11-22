import winston from "winston";
import { envConfig } from "./envConfig.js";
import { maskEmail, maskName } from "../lib/pii/index.js";

const { combine, timestamp, errors, colorize, printf, json } = winston.format;

const SENSITIVE_KEYS = new Set([
  "authorization",
  "cookie",
  "password",
  "token",
  "accesstoken",
  "idtoken",
  "refreshToken",
  "refreshtoken",
  "email",
  "name",
  "phone",
  "avatarurl",
  "googleid",
  "emailcipher",
  "namecipher",
  "avatarurlcipher",
  "googleidcipher",
]);

function redactValue(key: string, value: unknown): unknown {
  const normalized = key.toLowerCase();
  if (!SENSITIVE_KEYS.has(normalized) && !normalized.includes("token")) {
    return value;
  }

  if (typeof value !== "string") return "[redacted]";
  if (normalized === "email") return maskEmail(value);
  if (normalized === "name") return maskName(value);
  return "[redacted]";
}

function redactMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = redactMeta(value as Record<string, unknown>);
    } else {
      out[key] = redactValue(key, value);
    }
  }
  return out;
}

const consoleFormat = combine(
  colorize({ all: true }),
  timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
  errors({ stack: true }),
  printf(({ level, message, timestamp, stack, ...meta }) => {
    const safeMeta = redactMeta(meta as Record<string, unknown>);
    const metaStr = Object.keys(safeMeta).length
      ? ` ${JSON.stringify(safeMeta)}`
      : "";
    return stack
      ? `${timestamp} ${level}: ${message}${metaStr}\n${stack}`
      : `${timestamp} ${level}: ${message}${metaStr}`;
  }),
);

const logger = winston.createLogger({
  level: envConfig.logLevel,
  defaultMeta: { service: "punji-server" },
  transports: [
    new winston.transports.Console({
      format:
        envConfig.nodeEnv === "production"
          ? combine(
              timestamp(),
              errors({ stack: true }),
              winston.format((info) => {
                const { level, message, timestamp, ...rest } = info;
                return {
                  level,
                  message,
                  timestamp,
                  ...redactMeta(rest as Record<string, unknown>),
                };
              })(),
              json(),
            )
          : consoleFormat,
    }),
  ],
});

export const morganStream = {
  write: (message: string) => {
    logger.http(message.trim());
  },
};

export default logger;
