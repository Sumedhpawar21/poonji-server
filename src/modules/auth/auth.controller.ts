import type { Request, Response } from "express";
import { envConfig } from "../../config/envConfig.js";
import { AppError } from "../../lib/errors/AppError.js";
import { SuccessResponse } from "../../lib/responses/SuccessResponse.js";
import type { AuthedRequest } from "../../middleware/requireAuth.js";
import * as authService from "./auth.service.js";
import type { GoogleLoginBody } from "./auth.validation.js";

function publicOrigin() {
  return envConfig.googleRedirectUri.replace(/\/auth\/google\/callback$/, "");
}

function bearerToken(req: Request) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError("Authentication required", 401);
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    throw new AppError("Authentication required", 401);
  }
  return token;
}

export async function loginWithGoogle(req: Request, res: Response) {
  const { idToken } = req.body as GoogleLoginBody;
  const result = await authService.loginWithGoogle(idToken);

  return new SuccessResponse("Signed in with Google successfully", result).send(
    res,
  );
}

export async function getMe(req: Request, res: Response) {
  const user = await authService.getMe((req as AuthedRequest).userId);
  return new SuccessResponse("Authenticated", { user }).send(res);
}

export async function logout(req: Request, res: Response) {
  await authService.logout(bearerToken(req));
  return new SuccessResponse("Signed out successfully", { ok: true }).send(res);
}

export async function deleteAccount(req: Request, res: Response) {
  const authed = req as AuthedRequest;
  await authService.deleteAccount(authed.userId, bearerToken(req));
  return new SuccessResponse("Account deleted", { ok: true }).send(res);
}

export async function startGoogleOAuth(req: Request, res: Response) {
  const loginId = String(req.query.login_id);
  const authUrl = await authService.startGoogleOAuth(loginId);
  return res.redirect(authUrl);
}

export async function googleOAuthCallback(req: Request, res: Response) {
  try {
    await authService.handleGoogleOAuthCallback({
      code: typeof req.query.code === "string" ? req.query.code : undefined,
      state: typeof req.query.state === "string" ? req.query.state : undefined,
      error: typeof req.query.error === "string" ? req.query.error : undefined,
    });

    return res.redirect(`${publicOrigin()}/auth/google/done?ok=1`);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Google sign-in failed";
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.status(400).send(`<!doctype html>
<html>
  <head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
  <body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center">
    <h1>Sign-in failed</h1>
    <p>${message}</p>
    <p>Close this window and return to Poonji.</p>
  </body>
</html>`);
  }
}

export function googleOAuthDone(_req: Request, res: Response) {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(`<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Poonji</title>
  </head>
  <body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;background:#F5FCF8;color:#123">
    <h1 style="margin-top:3rem">You're signed in</h1>
    <p style="font-size:1.05rem;line-height:1.5">Switch back to the <strong>Poonji</strong> app now.<br/>It will finish signing you in automatically.</p>
  </body>
</html>`);
}

export async function googleLoginStatus(req: Request, res: Response) {
  const loginId = String(req.params.loginId);
  const result = await authService.getGoogleLoginStatus(loginId);

  if (result.status === "pending") {
    return new SuccessResponse("Pending", { status: "pending" }).send(res);
  }

  return new SuccessResponse("Signed in with Google successfully", {
    status: "ready",
    accessToken: result.accessToken,
    user: result.user,
  }).send(res);
}
