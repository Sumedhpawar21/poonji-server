import express from "express";
import type { Server } from "node:http";
import { envConfig } from "./config/envConfig.js";
import logger from "./config/logger.js";
import {
  checkPostgresConnection,
  closePostgres,
  closeRedis,
  connectRedis,
} from "./db/index.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { startCronJobs } from "./jobs/cron.js";
import askRouter from "./modules/ask/ask.routes.js";
import authRouter from "./modules/auth/auth.routes.js";
import commitmentsRouter from "./modules/commitments/commitments.routes.js";
import habitsRouter from "./modules/habits/habits.routes.js";
import healthRouter from "./modules/health/health.routes.js";
import homeRouter from "./modules/home/home.routes.js";
import ledgerRouter from "./modules/ledger/ledger.routes.js";
import notificationsRouter from "./modules/notifications/notifications.routes.js";
import settingsRouter from "./modules/settings/settings.routes.js";

async function bootstrap() {
  await connectRedis();

  const postgresOk = await checkPostgresConnection();
  if (!postgresOk) {
    throw new Error("Failed to connect to Postgres");
  }
  logger.info("Postgres connected");

  const app = express();

  app.use(requestLogger);
  app.use(express.json());

  app.use("/health", healthRouter);
  app.use("/auth", authRouter);
  app.use("/ledger", ledgerRouter);
  app.use("/settings", settingsRouter);
  app.use("/ask", askRouter);
  app.use("/home", homeRouter);
  app.use("/notifications", notificationsRouter);
  app.use("/commitments", commitmentsRouter);
  app.use("/habits", habitsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  const server: Server = app.listen(envConfig.port, () => {
    logger.info(`Server running on http://localhost:${envConfig.port}`, {
      env: envConfig.nodeEnv,
    });
    startCronJobs();
  });

  let isShuttingDown = false;

  async function shutdown(signal: string) {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    logger.info(`Received ${signal}. Starting graceful shutdown...`);

    const forceExitTimer = setTimeout(() => {
      logger.error("Forced shutdown after timeout", {
        timeoutMs: envConfig.shutdownTimeoutMs,
      });
      process.exit(1);
    }, envConfig.shutdownTimeoutMs);

    forceExitTimer.unref();

    server.close(async (error) => {
      if (error) {
        logger.error("Error while closing HTTP server", { error });
        process.exit(1);
      }

      try {
        await Promise.all([closeRedis(), closePostgres()]);
        logger.info("Shutdown complete.");
        process.exit(0);
      } catch (shutdownError) {
        logger.error("Error during resource cleanup", { error: shutdownError });
        process.exit(1);
      }
    });
  }

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", { reason });
  });

  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception", { error });
    void shutdown("uncaughtException");
  });
}

bootstrap().catch((error) => {
  logger.error("Failed to start server", { error });
  process.exit(1);
});
