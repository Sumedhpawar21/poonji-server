import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { envConfig } from "../config/envConfig.js";
import logger from "../config/logger.js";
import * as schema from "./schema/index.js";

const queryClient = postgres(envConfig.databaseUrl, {
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle(queryClient, { schema });

export async function checkPostgresConnection(): Promise<boolean> {
  try {
    await queryClient`select 1`;
    return true;
  } catch (error) {
    logger.error("Postgres connection check failed", { error });
    return false;
  }
}

export async function closePostgres(): Promise<void> {
  await queryClient.end({ timeout: 5 });
  logger.info("Postgres connection closed");
}
