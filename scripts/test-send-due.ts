import postgres from "postgres";
import { sendDueNudges } from "../src/jobs/sendDue.js";

const sql = postgres(
  process.env.DATABASE_URL || "postgresql://punji:punji@localhost:5432/punji",
);
const userId = "46ff0586-666c-4616-b345-2db1254cc6ff";

await sql`
  update commitments
  set next_fire_at = now() - interval '2 minutes'
  where user_id = ${userId} and status = 'active'
`;
await sql`
  update habits
  set enabled = true, next_fire_at = now() - interval '2 minutes'
  where user_id = ${userId}
`;

const dueC = await sql`
  select id, next_fire_at from commitments
  where user_id = ${userId} and next_fire_at <= now()
`;
const dueH = await sql`
  select id, enabled, next_fire_at from habits
  where user_id = ${userId} and next_fire_at <= now()
`;
console.log("due commitments", dueC);
console.log("due habits", dueH);

const result = await sendDueNudges();
console.log("sendDue", result);

const notices = await sql`
  select id, "group", occurrence_key, pushed_at, created_at
  from notices
  where user_id = ${userId}
  order by created_at desc
  limit 6
`;
console.log("recent notices", notices);
await sql.end();
