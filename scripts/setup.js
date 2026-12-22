import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const template = readFileSync("backend/.env.example", "utf8");
try {
  writeFileSync(
    "backend/.env",
    template
      .replace("DB_PASSWORD=", "DB_PASSWORD=" + randomBytes(32).toString("hex"))
      .replace(
        "DB_ADMIN_PASSWORD=",
        "DB_ADMIN_PASSWORD=" + randomBytes(32).toString("hex"),
      )
      .replace("SETUP_TOKEN=", "SETUP_TOKEN=" + randomBytes(24).toString("hex"))
      .replace(
        "ENCRYPTION_KEY=",
        "ENCRYPTION_KEY=" + randomBytes(32).toString("hex"),
      ),
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Created backend/.env. The company owner uses SETUP_TOKEN for first login. Keep the file private.",
  );
} catch (e) {
  if (e.code !== "EEXIST") throw e;
  console.log("Kept existing backend/.env. No keys changed.");
}
