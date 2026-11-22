# Firebase / FCM setup for Poonji

Do this once so device pushes work. Code already sends via `firebase-admin` and registers tokens from the app.

## A. Project

1. Open [Firebase Console](https://console.firebase.google.com/).
2. **Add project** (or reuse the Google Cloud project used for Google Sign-In).
3. Disable Analytics if you do not need it → Create.

## B. Android app

1. Project Overview → **Add app** → Android.
2. Package name: **`com.poonji.app`** (must match `app/app.json`).
3. Download **`google-services.json`**.
4. Place it at **`app/google-services.json`** (gitignored if private; keep a local copy).
5. `app/app.json` already points `android.googleServicesFile` at that file.

## C. Cloud Messaging

1. Firebase → **Build** → **Cloud Messaging** (enabled).
2. Google Cloud Console → **APIs & Services** → enable **Firebase Cloud Messaging API (V1)** for the same project.

## D. Server service account

1. Firebase → Project settings (gear) → **Service accounts**.
2. **Generate new private key** → download JSON.
3. On the API server `.env`, set one of:

```env
FIREBASE_SERVICE_ACCOUNT_JSON={"type":"service_account","project_id":"...",...}
```

or:

```env
GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/serviceAccount.json
```

Never commit the key.

## E. iOS (optional)

1. Add iOS app with bundle id **`com.poonji.app`**.
2. Apple Developer → create APNs Auth Key (.p8).
3. Firebase → Project settings → Cloud Messaging → upload APNs key.
4. Rebuild the iOS native app.

## F. After credentials

1. Start Postgres and apply `server/scripts/ensure-notifications-tables.sql` if tables are missing.
2. Native rebuild the app (not Expo Go):

```bash
cd app
npx expo prebuild
npx expo run:android
```

3. Sign in → allow notifications.
4. Reminders screen → **Send test push**, or `POST /notifications/test-send` with Bearer token.

## G. Checklist

- [ ] `app/google-services.json` present
- [ ] `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` on server
- [ ] Package / bundle id = `com.poonji.app`
- [ ] Native rebuild after adding Google services
- [ ] Notification permission granted on device

## Cron (already in server)

- `sendDue` every 2 minutes — commitments + habits with `next_fire_at <= now`
- `detectHabits` at 02:00 Asia/Kolkata — propose habits from ledger clusters

Disable with `CRON_ENABLED=false`.
