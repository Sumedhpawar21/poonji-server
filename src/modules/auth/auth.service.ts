import { eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { users } from "../../db/schema/index.js";
import { AppError } from "../../lib/errors/AppError.js";
import {
  decryptOptional,
  decryptPii,
  encryptOptional,
  encryptPii,
  hashForLookup,
} from "../../lib/pii/index.js";
import {
  consumeOAuthState,
  createGoogleAuthUrl,
  exchangeGoogleCode,
  readLoginResult,
  revokeAccessToken,
  signAccessToken,
  storeLoginResult,
  storeOAuthState,
  toPublicUser,
  verifyAccessToken,
  verifyGoogleIdToken,
  type AuthSessionPayload,
} from "./auth.utils.js";

function encryptedIdentity(identity: {
  googleId: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}) {
  return {
    googleIdHash: hashForLookup(identity.googleId),
    googleIdCipher: encryptPii(identity.googleId),
    emailHash: hashForLookup(identity.email),
    emailCipher: encryptPii(identity.email),
    nameCipher: encryptOptional(identity.name),
    avatarUrlCipher: encryptOptional(identity.avatarUrl),
  };
}

function userFromRow(row: typeof users.$inferSelect) {
  return toPublicUser({
    id: row.id,
    email: decryptPii(row.emailCipher),
    name: decryptOptional(row.nameCipher),
    avatarUrl: decryptOptional(row.avatarUrlCipher),
    createdAt: row.createdAt,
  });
}

async function upsertGoogleUser(idToken: string): Promise<AuthSessionPayload> {
  const identity = await verifyGoogleIdToken(idToken);
  const encrypted = encryptedIdentity(identity);

  const existing = await db.query.users.findFirst({
    where: eq(users.googleIdHash, encrypted.googleIdHash),
  });

  let user = existing;

  if (!user) {
    const [created] = await db
      .insert(users)
      .values(encrypted)
      .onConflictDoUpdate({
        target: users.emailHash,
        set: {
          googleIdHash: encrypted.googleIdHash,
          googleIdCipher: encrypted.googleIdCipher,
          emailCipher: encrypted.emailCipher,
          nameCipher: encrypted.nameCipher,
          avatarUrlCipher: encrypted.avatarUrlCipher,
          updatedAt: new Date(),
        },
      })
      .returning();

    user = created;
  } else {
    const [updated] = await db
      .update(users)
      .set({
        emailHash: encrypted.emailHash,
        emailCipher: encrypted.emailCipher,
        nameCipher: encrypted.nameCipher,
        avatarUrlCipher: encrypted.avatarUrlCipher,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning();

    user = updated;
  }

  if (!user) {
    throw new AppError("Failed to create or load user", 500);
  }

  const accessToken = await signAccessToken(user.id);

  return {
    accessToken,
    user: userFromRow(user),
  };
}

export async function loginWithGoogle(idToken: string) {
  return upsertGoogleUser(idToken);
}

export async function startGoogleOAuth(loginId: string) {
  const state = await storeOAuthState(loginId);
  return createGoogleAuthUrl(state);
}

export async function handleGoogleOAuthCallback(input: {
  code?: string;
  state?: string;
  error?: string;
}) {
  if (input.error) {
    throw new AppError(`Google OAuth error: ${input.error}`, 400);
  }

  if (!input.code || !input.state) {
    throw new AppError("Missing Google OAuth code or state", 400);
  }

  const { loginId } = await consumeOAuthState(input.state);
  const idToken = await exchangeGoogleCode(input.code);
  const session = await upsertGoogleUser(idToken);
  await storeLoginResult(loginId, session);
  return loginId;
}

export async function getGoogleLoginStatus(loginId: string) {
  return readLoginResult(loginId);
}

export async function getMe(userId: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
  });

  if (!user) {
    throw new AppError("User not found", 401);
  }

  return userFromRow(user);
}

export async function logout(accessToken: string) {
  const session = await verifyAccessToken(accessToken);
  await revokeAccessToken(session.jti, session.exp);
}

export async function deleteAccount(userId: string, accessToken: string) {
  const session = await verifyAccessToken(accessToken);
  if (session.userId !== userId) {
    throw new AppError("Forbidden", 403);
  }

  const deleted = await db
    .delete(users)
    .where(eq(users.id, userId))
    .returning({ id: users.id });

  if (deleted.length === 0) {
    throw new AppError("User not found", 404);
  }

  await revokeAccessToken(session.jti, session.exp);
}
