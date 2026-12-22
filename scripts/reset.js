import { config, database, token } from "../backend/src/lib.js";
import bcrypt from "bcryptjs";
if (!process.argv.includes("--confirm")) {
  console.log(
    "Cloud owner recovery only. This invalidates all sessions and pauses automation. Run npm run reset-password -- --confirm to continue.",
  );
  process.exit(1);
}
const c = await database(config().mongo);
try {
  const password = token();
  const r = await c.owner.updateOne(
    { _id: "company" },
    {
      $set: {
        password: await bcrypt.hash(password, 12),
        mode: "off",
        authVersion: token(),
      },
      $inc: { version: 1 },
    },
  );
  if (!r.matchedCount) throw Error("No account found");
  await c.sessions.deleteMany({});
  await c.audit("Owner password reset");
  console.log(
    "Temporary password (private). Change it after sign in.\n" + password,
  );
} finally {
  await c.client.close();
}
