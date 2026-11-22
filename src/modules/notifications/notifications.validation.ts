import { z } from "zod";

export const registerDeviceTokenSchema = z.object({
  body: z.object({
    token: z.string().min(10).max(4096),
    platform: z.enum(["android", "ios"]),
  }),
});

export const noticeIdSchema = z.object({
  params: z.object({
    id: z.string().uuid(),
  }),
});

export const testSendSchema = z.object({
  body: z
    .object({
      title: z.string().min(1).max(80).optional(),
      body: z.string().min(1).max(200).optional(),
    })
    .optional()
    .default({}),
});

export type RegisterDeviceTokenBody = z.infer<
  typeof registerDeviceTokenSchema
>["body"];
export type TestSendBody = z.infer<typeof testSendSchema>["body"];
