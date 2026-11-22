import { db } from "../src/db/index.ts";
import { users } from "../src/db/schema/index.ts";
import {
  decryptOptional,
  decryptPii,
} from "../src/lib/pii/index.ts";
import {
  signAccessToken,
  toPublicUser,
} from "../src/modules/auth/auth.utils.ts";

let user = await db.query.users.findFirst();
if (!user) {
  throw new Error("No users found — sign in once from the app first");
}

const token = await signAccessToken(user.id);
const publicUser = toPublicUser({
  id: user.id,
  email: decryptPii(user.emailCipher),
  name: decryptOptional(user.nameCipher),
  avatarUrl: decryptOptional(user.avatarUrlCipher),
  createdAt: user.createdAt,
});

process.stdout.write(JSON.stringify({ token, user: publicUser }));
process.exit(0);
