import {
  checkPostgresConnection,
  checkRedisConnection,
} from "../../db/index.js";
import { getTimestamp } from "./health.utils.js";

export async function getHealthStatus() {
  const [postgres, redis] = await Promise.all([
    checkPostgresConnection(),
    checkRedisConnection(),
  ]);

  const healthy = postgres && redis;

  return {
    status: healthy ? "ok" : "degraded",
    timestamp: getTimestamp(),
    services: {
      postgres: postgres ? "up" : "down",
      redis: redis ? "up" : "down",
    },
  };
}
