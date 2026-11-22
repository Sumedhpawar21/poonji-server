import { z } from "zod";

export const googleLoginSchema = z.object({
  body: z.object({
    idToken: z.string().min(1, "Google ID token is required"),
  }),
});

export const googleStartQuerySchema = z.object({
  query: z.object({
    login_id: z.string().min(8, "login_id is required"),
  }),
});

export type GoogleLoginBody = z.infer<typeof googleLoginSchema>["body"];
