import { and, eq, lte, isNotNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { commitments, habits } from "../db/schema/index.js";
import logger from "../config/logger.js";
import {
  commitmentNudgeCopy,
  habitNudgeCopy,
} from "../lib/notifications/copy.js";
import {
  inQuietHours,
  nextQuietHoursEnd,
  toZonedParts,
} from "../lib/schedule/time.js";
import { bumpCommitmentNextFire } from "../modules/commitments/commitments.service.js";
import { toPublicCommitment } from "../modules/commitments/commitments.utils.js";
import {
  bumpHabitNextFire,
  habitAlreadyLoggedToday,
} from "../modules/habits/habits.service.js";
import { decryptPii } from "../lib/pii/index.js";
import * as notificationsService from "../modules/notifications/notifications.service.js";
import { getSettingsBundle } from "../modules/settings/settings.service.js";

const BATCH = 100;

export async function sendDueNudges() {
  const now = new Date();
  let commitmentSent = 0;
  let habitSent = 0;

  const dueCommitments = await db
    .select()
    .from(commitments)
    .where(
      and(
        eq(commitments.status, "active"),
        isNotNull(commitments.nextFireAt),
        lte(commitments.nextFireAt, now),
      ),
    )
    .limit(BATCH);

  for (const row of dueCommitments) {
    try {
      const settings = await getSettingsBundle(row.userId);
      if (settings.settings.quietHours && inQuietHours(now)) {
        await db
          .update(commitments)
          .set({ nextFireAt: nextQuietHoursEnd(now), updatedAt: now })
          .where(eq(commitments.id, row.id));
        continue;
      }

      const pub = toPublicCommitment(row);
      const copy = commitmentNudgeCopy(
        pub.title,
        row.amount,
        settings.settings.maskNotifications,
      );
      const dateKey = toZonedParts(now).dateKey;
      const occurrenceKey = `commitment:${row.id}:${dateKey}`;

      const notice = await notificationsService.createNotice({
        userId: row.userId,
        group: "bills",
        title: copy.title,
        body: copy.body,
        icon: row.icon,
        commitmentId: row.id,
        deepLink: undefined,
        occurrenceKey,
      });

      const deepLink = `poonji://nudge/${notice?.id ?? row.id}`;
      if (notice?.id) {
        // patch deep link via recreate is heavy — encode in push data
      }

      const push = await notificationsService.pushToUser(row.userId, {
        title: copy.title,
        body: copy.body,
        data: {
          noticeId: notice?.id ?? "",
          commitmentId: row.id,
          deepLink,
          type: "commitment",
        },
      });
      if (notice?.id && push.sent > 0) {
        await notificationsService.markNoticePushed(notice.id);
      }

      await bumpCommitmentNextFire(row.id, now, row);
      commitmentSent += 1;
    } catch (error) {
      logger.warn("Commitment nudge failed", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  const dueHabits = await db
    .select()
    .from(habits)
    .where(
      and(
        eq(habits.enabled, true),
        isNotNull(habits.nextFireAt),
        lte(habits.nextFireAt, now),
      ),
    )
    .limit(BATCH);

  for (const row of dueHabits) {
    try {
      const settings = await getSettingsBundle(row.userId);
      if (settings.settings.quietHours && inQuietHours(now)) {
        await db
          .update(habits)
          .set({ nextFireAt: nextQuietHoursEnd(now), updatedAt: now })
          .where(eq(habits.id, row.id));
        continue;
      }

      const logged = await habitAlreadyLoggedToday(row.userId, row);
      if (logged) {
        await bumpHabitNextFire(row.id, row.dowMask, row.localStart);
        continue;
      }

      const label = decryptPii(row.labelCipher);
      const copy = habitNudgeCopy(
        label,
        row.typicalAmount,
        settings.settings.maskNotifications,
      );
      const dateKey = toZonedParts(now).dateKey;
      const occurrenceKey = `habit:${row.id}:${dateKey}`;

      const notice = await notificationsService.createNotice({
        userId: row.userId,
        group: "cycle",
        title: copy.title,
        body: copy.body,
        icon: row.icon,
        habitId: row.id,
        occurrenceKey,
      });

      const deepLink = `poonji://nudge/${notice?.id ?? row.id}`;
      const push = await notificationsService.pushToUser(row.userId, {
        title: copy.title,
        body: copy.body,
        data: {
          noticeId: notice?.id ?? "",
          habitId: row.id,
          deepLink,
          type: "habit",
          prefillTitle: label,
          prefillAmount: String(row.typicalAmount),
        },
      });
      if (notice?.id && push.sent > 0) {
        await notificationsService.markNoticePushed(notice.id);
      }

      await bumpHabitNextFire(row.id, row.dowMask, row.localStart);
      habitSent += 1;
    } catch (error) {
      logger.warn("Habit nudge failed", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  return { commitmentSent, habitSent };
}
