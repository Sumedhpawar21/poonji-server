import { readFileSync } from "node:fs";
import {
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { envConfig } from "../../config/envConfig.js";
import logger from "../../config/logger.js";

let app: App | null = null;

function loadServiceAccount(): ServiceAccount | null {
  const raw = envConfig.firebaseServiceAccountJson;
  if (raw) {
    try {
      return JSON.parse(raw) as ServiceAccount;
    } catch {
      logger.warn("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
      return null;
    }
  }
  const path = envConfig.googleApplicationCredentials;
  if (path) {
    try {
      return JSON.parse(readFileSync(path, "utf8")) as ServiceAccount;
    } catch (error) {
      logger.warn("Could not read GOOGLE_APPLICATION_CREDENTIALS", { error });
      return null;
    }
  }
  return null;
}

export function initFirebaseAdmin() {
  if (app || getApps().length > 0) {
    app = getApps()[0] ?? app;
    return Boolean(app || getApps().length);
  }
  const cred = loadServiceAccount();
  if (!cred) {
    logger.warn(
      "Firebase Admin not configured — FCM sends will be skipped until credentials are set",
    );
    return false;
  }
  app = initializeApp({
    credential: cert(cred),
  });
  logger.info("Firebase Admin initialized");
  return true;
}

export type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, string>;
};

export async function sendFcmToTokens(
  tokens: string[],
  payload: PushPayload,
): Promise<{ sent: number; failed: string[] }> {
  if (tokens.length === 0) return { sent: 0, failed: [] };
  if (!initFirebaseAdmin() || getApps().length === 0) {
    logger.warn("Skipping FCM send — admin not ready");
    return { sent: 0, failed: tokens };
  }

  const messaging = getMessaging();
  const failed: string[] = [];
  let sent = 0;

  for (const token of tokens) {
    try {
      await messaging.send({
        token,
        notification: {
          title: payload.title,
          body: payload.body,
        },
        data: payload.data,
        android: {
          priority: "high",
        },
      });
      sent += 1;
    } catch (error) {
      failed.push(token);
      logger.warn("FCM send failed for token", {
        error: error instanceof Error ? error.message : error,
      });
    }
  }

  return { sent, failed };
}
