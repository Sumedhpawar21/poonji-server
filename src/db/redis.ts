import { Redis } from "ioredis";
import { envConfig } from "../config/envConfig.js";
import logger from "../config/logger.js";

export const redis = new Redis(envConfig.redisUrl, {
  maxRetriesPerRequest: 3,
  lazyConnect: true,
});

redis.on("error", (error: Error) => {
  logger.error("Redis client error", { error });
});

export async function connectRedis(): Promise<void> {
  if (redis.status === "ready" || redis.status === "connecting") {
    return;
  }

  await redis.connect();
  logger.info("Redis connected");
}

export async function checkRedisConnection(): Promise<boolean> {
  try {
    const result = await redis.ping();
    return result === "PONG";
  } catch (error) {
    logger.error("Redis connection check failed", { error });
    return false;
  }
}

export async function closeRedis(): Promise<void> {
  if (redis.status === "end") {
    return;
  }

  await redis.quit();
  logger.info("Redis connection closed");
}
