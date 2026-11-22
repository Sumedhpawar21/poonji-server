import { db } from "../src/db/index.ts";
import { users } from "../src/db/schema/index.ts";
import { signAccessToken } from "../src/modules/auth/auth.utils.ts";

const stamp = Date.now();
const [user] = await db
  .insert(users)
  .values({
    googleId: `delete-me-${stamp}`,
    email: `delete-me-${stamp}@poonji.local`,
    name: "Delete Me",
  })
  .returning();

const token = await signAccessToken(user.id);
process.stdout.write(JSON.stringify({ token, id: user.id }));
process.exit(0);
