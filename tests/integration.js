import { importMvp } from "../scripts/import.js";
import { ObjectId } from "mongodb";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { database, token, config } from "../backend/src/lib.js";
import { engine } from "../backend/src/worker.js";
import { appFor } from "../backend/src/app.js";
import { fixture } from "./fixture.js";
import { simpleParser } from "mailparser";
import { assess, facts } from "../backend/src/ai.js";

const input =
  process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/mailora_test";
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/mailora_[a-z_]+$/.test(input))
  throw Error("Use a local test URI only.");
// Unique disposable database, never load the private .env file.
const cfg = config({
  APP_ORIGIN: "http://localhost:5173",
  MONGODB_URI: input + "_" + randomBytes(10).toString("hex"),
  SETUP_TOKEN: token(),
  ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  GEMINI_API_KEY: "mock",
  GOOGLE_CLIENT_ID: "mock",
  GOOGLE_CLIENT_SECRET: "mock",
});
const c = await database(cfg.mongo);
const addr = "desk@example.org",
  inbound = new Map(),
  sent = [];
let interrupted = false;
const provider = async () => async (path, payload) => {
  if (path === "profile") return { historyId: "1" };
  if (path.startsWith("messages?")) return { messages: [...inbound.values()] };
  if (path.startsWith("history?"))
    return {
      historyId: "2",
      history: [
        {
          messagesAdded: [...inbound.values()].map((message) => ({ message })),
        },
      ],
    };
  if (path.startsWith("threads/"))
    return {
      messages: [inbound.get(path.split("/")[1].split("?")[0].slice(1))],
    };
  if (path === "messages/send") {
    const p = await simpleParser(Buffer.from(payload.raw, "base64url"));
    sent.push({ to: p.to.value[0].address, text: p.text, mid: p.inReplyTo });
    if (interrupted) throw Error("Unconfirmed");
    return { id: "sent-" + sent.length };
  }
  if (path.startsWith("messages/"))
    return inbound.get(path.split("/")[1].split("?")[0]);
  throw Error("Unexpected API request");
};
const ai = async (cfg, o, m) =>
  assess(o, m, facts(o, m), {
    category: "hours",
    language: "en",
    fullyAnswered: true,
    factIds: [1],
    draft: "Proposed draft",
  });
const w = engine(c, cfg, { provider, ai });
const server = appFor(c, cfg, w).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
let cookie = "";
const api = async (path, data, expected = 200, origin = cfg.origin) => {
  const r = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/" + path,
    {
      method: data ? "POST" : "GET",
      headers: {
        origin,
        cookie,
        "x-mailora": "1",
        "content-type": "application/json",
      },
      body: JSON.stringify(data),
    },
  );
  if (r.headers.get("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  const json = await r.json();
  assert.equal(
    r.status,
    expected,
    path + " — " + (json.error || "unexpected status"),
  );
  return json;
};
try {
  await api("workspace", undefined, 401);
  const owner = {
    name: "Garage",
    email: "desk@example.org",
    password: token(),
    setupToken: cfg.setup,
  };
  await api("setup", { ...owner, setupToken: "wrong" }, 403);
  await api("setup", owner);
  await api("setup", owner, 409);
  await api("mode", { mode: "auto" }, 403, "https://another.example.com");
  await api("profile", {
    ...(await api("workspace")).profile,
    hours: "We open at 9 am.",
  });
  await api("sources", {
    title: "Contact",
    text: "Our address is 12 Garden Street.",
  });
  const info = await api("workspace");
  assert.equal(info.sources.length, 1);
  assert.ok(!info.password && !info.authVersion);
  const demo = await api("demo", {
    from: "guest@example.org",
    subject: "Opening hours",
    body: "When are you open?",
  });
  const mail = async (id) => (await api("mail/" + id)).m;
  await api("mail/" + demo.id, { action: "generate" });
  const d = await mail(demo.id);
  await api("mail/" + d._id, { action: "approve", rev: d.rev, draft: d.draft });
  await api("mail/" + d._id, { action: "send", rev: d.rev + 1 }, 409);
  assert.equal(sent.length, 0);
  console.log(
    "PASS: protected setup, session, origin, knowledge, demo approval and send rejection",
  );
  await c.boxes.insertOne({
    _id: addr,
    enabled: false,
    epoch: token(),
    connected: new Date(),
    next: new Date(),
  });
  await api("mailbox", { address: addr, action: "enable" });
  await api("mode", { mode: "auto", limit: 20 }, 400);
  await api("mode", { mode: "auto", confirmed: true, limit: 20 });
  const add = (id, text, sender = id + "@example.org") =>
    inbound.set(id, fixture(id, "", text, sender));
  add("old");
  inbound.get("old").internalDate -= 864e5;
  add("a");
  add("bulk", "Unsubscribe");
  add("q", "I need a refund.");
  add("otp", "My verification code is private.");
  await w.tick();
  const row = (gid) => c.mail.findOne({ gid });
  assert.equal((await row("old")).status, "inbox");
  assert.equal((await row("bulk")).status, "skipped");
  assert.equal((await row("q")).status, "review");
  assert.equal((await row("otp")).status, "skipped");
  assert.equal((await row("a")).status, "sent");
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /9 am/);
  assert.equal(sent[0].to, "a@example.org");
  assert.equal(sent[0].mid, "<ma@example.org>");
  await w.sync(addr);
  assert.equal(await c.mail.countDocuments({ box: addr }), 5);
  console.log(
    "PASS: auto-sync + exact fact reply, MIME thread, old mail, OTP, marketing, complaint and history replay",
  );
  const q = await row("q");
  await w.edit(q._id, q.rev, "approve", "Please contact the service desk.");
  const claims = await Promise.allSettled([
    w.deliver(q._id, false, q.rev + 1),
    w.deliver(q._id, false, q.rev + 1),
  ]);
  assert.equal(claims.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(sent.length, 2);
  add("rapid", undefined, "a@example.org");
  await w.sync(addr);
  await w.tick();
  assert.equal((await row("rapid")).status, "review");
  assert.equal(sent.length, 2);
  interrupted = true;
  add("lost");
  await w.sync(addr);
  await w.tick();
  assert.equal((await row("lost")).status, "unknown");
  await w.tick();
  assert.equal(sent.length, 3);
  await w.deliver((await row("lost"))._id, false, 1).catch(() => {});
  assert.equal(sent.length, 3);
  console.log(
    "PASS: concurrent claims, sender cooldown and no retry on ambiguous delivery",
  );
  add("pause");
  await w.sync(addr);
  await api("mode", { mode: "off", limit: 20 });
  await w.tick();
  assert.equal((await row("pause")).status, "review");
  assert.equal(sent.length, 3);
  assert.equal((await api("mail?filter=sent")).count, 2);
  assert.equal((await api("workspace")).stats.auto, 1);
  await api("logout", {});
  await api("workspace", undefined, 401);
  await api("login", owner);
  console.log("PASS: pause, Sent records, metrics and logout/login");
  const companyId = new ObjectId(),
    createdBy = new ObjectId();
  await c.db
    .collection("companies")
    .insertOne({ _id: companyId, name: "Garage", createdBy });
  await c.db
    .collection("users")
    .insertOne({ _id: createdBy, email: owner.email });
  await c.db
    .collection("emails")
    .insertOne({
      companyId,
      gmailId: "legacy",
      draft: "previous message",
      status: "sent",
    });
  await c.owner.updateOne({ _id: "company" }, { $set: { sources: [] } });
  const preview = await importMvp(c, c.db, companyId.toString());
  assert.equal(preview.messages, 1);
  assert.equal((await importMvp(c, c.db, companyId.toString(), true)).added, 1);
  assert.equal((await importMvp(c, c.db, companyId.toString(), true)).added, 0);
  assert.equal((await row("legacy")).sentBody, "previous message");
  console.log(
    "PASS: read-only MVP import preview, sent history and repeat import",
  );
} finally {
  await new Promise((r) => server.close(r));
  await c.db.dropDatabase();
  await c.client.close();
}
