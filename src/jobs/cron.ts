import { schedule } from "node-cron";
import { envConfig } from "../config/envConfig.js";
import logger from "../config/logger.js";
import { initFirebaseAdmin } from "../lib/notifications/fcm.js";
import { detectHabitsForAllUsers } from "../modules/habits/habits.detect.js";
import { sendDueNudges } from "./sendDue.js";

let started = false;

export function startCronJobs() {
  if (started) return;
  started = true;

  if (!envConfig.cronEnabled) {
    logger.info("Cron disabled (CRON_ENABLED=false)");
    return;
  }

  initFirebaseAdmin();

  // Every 2 minutes: due commitments + habits
  schedule("*/2 * * * *", () => {
    void sendDueNudges()
      .then((result) => {
        if (result.commitmentSent + result.habitSent > 0) {
          logger.info("sendDue complete", result);
        }
      })
      .catch((error) => {
        logger.error("sendDue failed", { error });
      });
  });

  // 02:00 Asia/Kolkata — habit detection
  schedule(
    "0 2 * * *",
    () => {
      void detectHabitsForAllUsers()
        .then((result) => {
          logger.info("detectHabits complete", result);
        })
        .catch((error) => {
          logger.error("detectHabits failed", { error });
        });
    },
    { timezone: "Asia/Kolkata" },
  );

  logger.info("Cron jobs registered (sendDue */2, detectHabits 02:00 IST)");
}
