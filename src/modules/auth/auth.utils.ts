import { randomBytes } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { createRemoteJWKSet, jwtVerify, decodeJwt, SignJWT } from "jose";
import { envConfig } from "../../config/envConfig.js";
import logger from "../../config/logger.js";
import { AppError } from "../../lib/errors/AppError.js";
import { redis } from "../../db/redis.js";

const googleClient = new OAuth2Client(
  envConfig.googleClientIdWeb,
  envConfig.googleClientSecret || undefined,
  envConfig.googleRedirectUri,
);

const jwtSecret = new TextEncoder().encode(envConfig.jwtSecret);
const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

const OAUTH_STATE_PREFIX = "auth:google:state:";
const OAUTH_LOGIN_PREFIX = "auth:google:login:";
const OAUTH_TTL_SECONDS = 300;
const TOKEN_REVOKE_PREFIX = "auth:revoke:";

export type GoogleIdentity = {
  googleId: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
};

export type AuthSessionPayload = {
  accessToken: string;
  user: {
    id: string;
    email: string;
    name: string | null;
    avatarUrl: string | null;
    memberSince: string;
  };
};

function assertGoogleConfigured() {
  if (
    !envConfig.googleClientIdWeb ||
    envConfig.googleClientIdWeb.startsWith("replace-me") ||
    !envConfig.googleClientSecret
  ) {
    throw new AppError(
      "Google OAuth is not configured. Set GOOGLE_CLIENT_ID_WEB and GOOGLE_CLIENT_SECRET.",
      500,
    );
  }
}

export function createGoogleAuthUrl(state: string) {
  assertGoogleConfigured();

  return googleClient.generateAuthUrl({
    access_type: "online",
    prompt: "select_account",
    scope: ["openid", "email", "profile"],
    state,
    redirect_uri: envConfig.googleRedirectUri,
  });
}

export async function storeOAuthState(loginId: string) {
  const state = randomBytes(24).toString("hex");
  await redis.set(
    `${OAUTH_STATE_PREFIX}${state}`,
    JSON.stringify({ loginId }),
    "EX",
    OAUTH_TTL_SECONDS,
  );
  return state;
}

export async function consumeOAuthState(state: string) {
  const key = `${OAUTH_STATE_PREFIX}${state}`;
  const raw = await redis.get(key);
  if (!raw) {
    throw new AppError("Invalid or expired OAuth state", 400);
  }
  await redis.del(key);
  return JSON.parse(raw) as { loginId: string };
}

export async function storeLoginResult(
  loginId: string,
  payload: AuthSessionPayload,
) {
  await redis.set(
    `${OAUTH_LOGIN_PREFIX}${loginId}`,
    JSON.stringify({ status: "ready", ...payload }),
    "EX",
    OAUTH_TTL_SECONDS,
  );
}

export async function readLoginResult(loginId: string) {
  const raw = await redis.get(`${OAUTH_LOGIN_PREFIX}${loginId}`);
  if (!raw) {
    return { status: "pending" as const };
  }

  const parsed = JSON.parse(raw) as AuthSessionPayload & { status: "ready" };
  await redis.del(`${OAUTH_LOGIN_PREFIX}${loginId}`);
  return parsed;
}

export async function exchangeGoogleCode(code: string) {
  assertGoogleConfigured();

  try {
    const { tokens } = await googleClient.getToken({
      code,
      redirect_uri: envConfig.googleRedirectUri,
    });

    if (!tokens.id_token) {
      throw new AppError("Google did not return an ID token", 401);
    }

    return tokens.id_token;
  } catch (error) {
    if (error instanceof AppError) throw error;

    logger.error("Google code exchange failed", {
      error: error instanceof Error ? error.message : error,
      redirectUri: envConfig.googleRedirectUri,
    });

    throw new AppError("Failed to exchange Google authorization code", 401);
  }
}

export async function verifyGoogleIdToken(
  idToken: string,
): Promise<GoogleIdentity> {
  try {
    const { payload } = await jwtVerify(idToken, googleJwks, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: envConfig.googleClientIdWeb,
      clockTolerance: 60,
    });

    if (!payload.sub || typeof payload.email !== "string") {
      throw new AppError("Google token is missing required claims", 401);
    }

    if (payload.email_verified === false) {
      throw new AppError("Google email is not verified", 401);
    }

    return {
      googleId: payload.sub,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : null,
      avatarUrl: typeof payload.picture === "string" ? payload.picture : null,
      emailVerified: payload.email_verified !== false,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;

    let decodedAud: unknown;
    try {
      decodedAud = decodeJwt(idToken).aud;
    } catch {
      decodedAud = undefined;
    }

    logger.error("Google ID token verification failed", {
      error: error instanceof Error ? error.message : error,
      expectedAudience: envConfig.googleClientIdWeb,
      // aud is a client id, not end-user PII
      tokenAudience: decodedAud,
    });

    throw new AppError("Invalid Google ID token", 401);
  }
}

export async function signAccessToken(userId: string): Promise<string> {
  const jti = randomBytes(16).toString("hex");

  return new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(envConfig.jwtExpiresIn)
    .sign(jwtSecret);
}

export async function verifyAccessToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, jwtSecret, {
      algorithms: ["HS256"],
    });

    if (!payload.sub || typeof payload.sub !== "string") {
      throw new AppError("Invalid access token", 401);
    }

    const jti = typeof payload.jti === "string" ? payload.jti : "";
    if (jti) {
      const revoked = await redis.get(`${TOKEN_REVOKE_PREFIX}${jti}`);
      if (revoked) {
        throw new AppError("Session has ended. Please sign in again.", 401);
      }
    }

    return {
      userId: payload.sub,
      jti,
      exp: typeof payload.exp === "number" ? payload.exp : undefined,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Invalid or expired access token", 401);
  }
}

export async function revokeAccessToken(jti: string, exp?: number) {
  if (!jti) return;

  const nowSeconds = Math.floor(Date.now() / 1000);
  const ttl =
    typeof exp === "number" && exp > nowSeconds ? exp - nowSeconds : 60 * 60 * 24 * 7;

  await redis.set(`${TOKEN_REVOKE_PREFIX}${jti}`, "1", "EX", ttl);
}

export function toPublicUser(user: {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  createdAt: Date;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    memberSince: user.createdAt.toISOString(),
  };
}
