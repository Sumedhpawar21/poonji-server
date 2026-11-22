import { z } from "zod";

const toggleKey = z.enum([
  "biometric",
  "maskNotifications",
  "useHistory",
  "quietHours",
]);

export const patchSettingsSchema = z.object({
  body: z
    .object({
      payday: z.number().int().min(1).max(28).optional(),
      toggle: toggleKey.optional(),
      tone: z.string().trim().min(1).max(120).optional(),
      currency: z.string().trim().min(1).max(80).optional(),
    })
    .refine(
      (body) =>
        body.payday !== undefined ||
        body.toggle !== undefined ||
        body.tone !== undefined ||
        body.currency !== undefined,
      { message: "Nothing to update." },
    ),
});

export type PatchSettingsBody = z.infer<typeof patchSettingsSchema>["body"];
export type ToggleKey = z.infer<typeof toggleKey>;
