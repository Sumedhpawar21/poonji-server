import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.js";
import { validateRequest } from "../../middleware/validateRequest.js";
import {
  deleteAccount,
  getMe,
  googleLoginStatus,
  googleOAuthCallback,
  googleOAuthDone,
  loginWithGoogle,
  logout,
  startGoogleOAuth,
} from "./auth.controller.js";
import {
  googleLoginSchema,
  googleStartQuerySchema,
} from "./auth.validation.js";

const authRouter = Router();

authRouter.get(
  "/google/start",
  validateRequest(googleStartQuerySchema),
  startGoogleOAuth,
);

authRouter.get("/google/callback", googleOAuthCallback);
authRouter.get("/google/done", googleOAuthDone);
authRouter.get("/google/status/:loginId", googleLoginStatus);

authRouter.post(
  "/google",
  validateRequest(googleLoginSchema),
  loginWithGoogle,
);

authRouter.get("/me", requireAuth, getMe);
authRouter.post("/logout", requireAuth, logout);
authRouter.delete("/me", requireAuth, deleteAccount);

export default authRouter;
