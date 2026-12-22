import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
import { MongoClient } from "mongodb";
export const token = () => randomBytes(32).toString("base64url");
export const hash = (x) => createHash("sha256").update(x).digest("base64url");
export const equal = (a, b) =>
  timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
export function fail(message, status = 400) {
  const e = new Error(message);
  e.public = true;
  e.status = status;
  throw e;
}
export const reason = (e) =>
  e.public ? e.message : "Operation interrupted. Check service connectivity.";
export function config(e = process.env) {
  const origin = new URL(e.APP_ORIGIN),
    production = e.NODE_ENV === "production";
  if (
    (production && origin.protocol !== "https:") ||
    origin.origin !== e.APP_ORIGIN ||
    (!production && !["localhost", "127.0.0.1"].includes(origin.hostname))
  )
    throw Error(
      "Use a local APP_ORIGIN or set NODE_ENV=production and an HTTPS origin without trailing slash.",
    );
  if (
    !e.MONGODB_URI ||
    !/^([a-f0-9]{64})$/i.test(e.ENCRYPTION_KEY || "") ||
    !e.SETUP_TOKEN ||
    e.SETUP_TOKEN.length < 32 ||
    e.SETUP_TOKEN === e.ENCRYPTION_KEY
  )
    throw Error(
      "Run npm run setup. Check MONGODB_URI, SETUP_TOKEN and ENCRYPTION_KEY.",
    );
  const model = (e.GEMINI_MODEL || "gemini-3.1-flash-lite")
    .trim()
    .replace(/^models\//, "");
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw Error("Invalid GEMINI_MODEL");
  return {
    origin: origin.origin,
    production,
    port: Number(e.PORT) || 4000,
    mongo: e.MONGODB_URI,
    key: Buffer.from(e.ENCRYPTION_KEY, "hex"),
    setup: e.SETUP_TOKEN,
    clientId: e.GOOGLE_CLIENT_ID,
    clientSecret: e.GOOGLE_CLIENT_SECRET,
    gemini: e.GEMINI_API_KEY,
    model,
    bulkDaily: Math.max(1, Number(e.BULK_DAILY) || 400),
    callback: origin.origin + "/api/gmail/callback",
    sync: Math.max(30, Math.min(3600, Number(e.SYNC_SECONDS) || 60)),
    proxy: production && e.TRUST_PROXY === "1",
  };
}
export function seal(key, plain, aad) {
  const nonce = randomBytes(12),
    c = createCipheriv("aes-256-gcm", key, nonce);
  c.setAAD(Buffer.from(aad));
  const encrypted = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([nonce, c.getAuthTag(), encrypted]).toString(
    "base64url",
  );
}
export function open(key, value, aad) {
  const raw = Buffer.from(value, "base64url"),
    d = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString(
    "utf8",
  );
}
export async function database(uri) {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 7000,
    writeConcern: { w: "majority" },
  });
  await client.connect();
  const db = client.db();
  const c = { client, db };
  for (const k of [
    "owner",
    "sessions",
    "boxes",
    "mail",
    "logs",
    "oauth",
    "limits",
    "bulk",
  ])
    c[k] = db.collection("mailora_" + k);
  for (const k of ["sessions", "logs", "oauth", "limits"])
    await c[k].createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  await c.mail.createIndex({ box: 1, gid: 1 }, { unique: true });
  await c.mail.createIndex({ box: 1, thread: 1, received: 1 });
  await c.mail.createIndex({ status: 1, received: -1 });
  await c.mail.createIndex({ received: -1 });
  await c.mail.createIndex({ status: 1, due: 1 });
  await c.logs.createIndex({ at: -1 });
  await c.bulk.createIndex({ status: 1, at: 1 });
  c.get = () => c.owner.findOne({ _id: "company" });
  c.audit = async (event, detail = "") => {
    await c.logs.insertOne({
      event,
      detail,
      at: new Date(),
      expires: new Date(Date.now() + 90 * 864e5),
    });
  };
  return c;
}
export const defaults = () => ({
  mode: "off",
  limit: 30,
  version: 1,
  profile: {
    name: "",
    website: "",
    description: "",
    services: "",
    hours: "",
    contact: "",
    address: "",
    signature: "",
    instructions: "",
  },
  sources: [],
  activated: new Date(),
  created: new Date(),
});
