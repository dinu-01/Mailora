import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { token, defaults, hash, equal, fail, reason } from "./lib.js";
import { startGoogle, finishGoogle, revoke } from "./gmail.js";
import { preview, validateURL } from "./site.js";
import { screen } from "./ai.js";

const text = (n) => z.string().trim().max(n);
const company = z
  .object({
    name: text(130).min(1),
    website: text(1500),
    description: text(50000),
    services: text(16000),
    hours: text(2000),
    contact: text(1000),
    address: text(1000),
    signature: text(500),
    instructions: text(2000),
  })
  .strict();
const pass = z
  .string()
  .min(12)
  .refine((p) => Buffer.byteLength(p) <= 72);
const login = z.object({
  email: z.email().max(200).toLowerCase(),
  password: z.string().max(100),
});
const setup = login.extend({
  password: pass,
  name: text(130).min(1),
  setupToken: text(300),
  description: text(50000).default(""),
  website: text(1500).default(""),
});
const throttle = (limit, windowMs = 60000) =>
  rateLimit({
    limit,
    windowMs,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Please wait before trying again." },
  });
const cleanBox = (b) => ({
  address: b._id,
  last: b.last,
  error: b.error,
  enabled: b.enabled,
  canLoad: !!b.olderPage,
  connected: b.connected,
});
export function appFor(c, cfg, engine) {
  const app = express();
  if (cfg.proxy) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(
    helmet({
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
      contentSecurityPolicy: {
        directives: {
          "upgrade-insecure-requests": cfg.production ? [] : null,
          "img-src": ["'self'", "data:"],
          "frame-ancestors": ["'none'"],
        },
      },
    }),
  );
  const api = express.Router();
  app.use("/api", api);
  api.use(
    cookieParser(),
    express.json({ limit: "190kb" }),
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      if (
        !["GET", "HEAD"].includes(req.method) &&
        (req.get("origin") !== cfg.origin || req.get("x-mailora") !== "1")
      )
        fail("Open the app at " + cfg.origin + " and try again.", 403);
      next();
    },
  );
  api.get("/health", async (req, res) => {
    await c.db.command({ ping: 1 });
    res.json({ ok: true });
  });
  const cookie = {
    secure: cfg.production,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  };
  async function sign(res, owner) {
    const id = token(),
      maxAge = 12 * 3600e3;
    await c.sessions.insertOne({
      _id: hash(id),
      authVersion: owner.authVersion,
      expires: new Date(Date.now() + maxAge),
    });
    res.cookie("mailora", id, { ...cookie, maxAge }).json({ ok: true });
  }
  api.use(async (req, res, next) => {
    req.owner = await c.get();
    req.sid = hash(req.cookies.mailora || "");
    req.logged = !!(
      req.owner &&
      (await c.sessions.findOne({
        _id: req.sid,
        authVersion: req.owner.authVersion,
        expires: { $gt: new Date() },
      }))
    );
    next();
  });
  api.get("/session", (req, res) =>
    res.json({ installed: !!req.owner, logged: req.logged }),
  );
  const authLimit = throttle(12, 15 * 60000);
  api.post("/setup", authLimit, async (req, res) => {
    if (req.owner) fail("A company is already configured.", 409);
    const d = setup.parse(req.body);
    if (!equal(cfg.setup, d.setupToken)) fail("Check your setup token.", 403);
    if (d.website) validateURL(d.website);
    const o = {
      ...defaults(),
      _id: "company",
      email: d.email,
      password: await bcrypt.hash(d.password, 12),
      authVersion: token(),
    };
    Object.assign(o.profile, {
      name: d.name,
      description: d.description,
      website: d.website,
    });
    await c.owner.insertOne(o);
    await c.audit("Company created");
    await sign(res, o);
  });
  api.post("/login", authLimit, async (req, res) => {
    const d = login.parse(req.body);
    if (
      !req.owner ||
      !(await bcrypt.compare(d.password, req.owner.password)) ||
      req.owner.email !== d.email
    )
      fail("Check your email and password.", 401);
    await sign(res, req.owner);
  });
  api.use((req, res, next) => {
    if (!req.logged) fail("Please sign in again.", 401);
    next();
  });
  api.post("/logout", async (req, res) => {
    await c.sessions.deleteOne({ _id: req.sid });
    res.clearCookie("mailora", cookie).json({ ok: true });
  });
  api.post("/password", authLimit, async (req, res) => {
    const d = z
      .object({ current: z.string().max(150), password: pass })
      .parse(req.body);
    if (!(await bcrypt.compare(d.current, req.owner.password)))
      fail("Check your current password.", 403);
    const authVersion = token();
    await c.owner.updateOne(
      { _id: "company" },
      { $set: { password: await bcrypt.hash(d.password, 12), authVersion } },
    );
    await c.sessions.deleteMany({});
    await c.audit("Password changed");
    await sign(res, { authVersion });
  });
  api.get("/workspace", async (req, res) => {
    const {
      email,
      profile,
      sources,
      mode,
      limit,
      activated,
      heartbeat,
      version,
    } = req.owner;
    const boxes = (await c.boxes.find().sort({ _id: 1 }).toArray()).map(
      cleanBox,
    );
    const logs = await c.logs.find().sort({ at: -1 }).limit(40).toArray();
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    const from = new Date(+day - 6 * 864e5);
    const grouped = await c.mail
      .aggregate([
        { $match: { source: "gmail" } },
        {
          $group: {
            _id: "$status",
            n: { $sum: 1 },
            auto: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ["$status", "sent"] }, "$auto"] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray();
    const stats = { all: 0, auto: 0 };
    for (const x of grouped) {
      stats[x._id] = x.n;
      stats.all += x.n;
      stats.auto += x.auto;
    }
    const series = Array.from({ length: 7 }, (_, i) => ({
      day: new Date(+from + i * 864e5).toISOString().slice(0, 10),
      received: 0,
      replies: 0,
    }));
    for (const [field, key] of [
      ["received", "received"],
      ["sentAt", "replies"],
    ]) {
      const points = await c.mail
        .aggregate([
          { $match: { source: "gmail", [field]: { $gte: from } } },
          {
            $group: {
              _id: { $dateToString: { date: "$" + field, format: "%Y-%m-%d" } },
              n: { $sum: 1 },
            },
          },
        ])
        .toArray();
      for (const row of series)
        row[key] = points.find((x) => x._id === row.day)?.n || 0;
    }
    res.json({
      email,
      profile,
      sources,
      mode,
      limit,
      activated,
      heartbeat,
      version,
      boxes,
      logs,
      stats,
      series,
      callback: cfg.callback,
      google: !!(cfg.clientId && cfg.clientSecret),
      gemini: !!cfg.gemini,
      model: cfg.model,
      sync: cfg.sync,
    });
  });
  async function change(req, data, event) {
    const r = await c.owner.updateOne(
      { _id: "company", version: req.owner.version },
      { $set: { ...data, activated: new Date() }, $inc: { version: 1 } },
    );
    if (!r.matchedCount) fail("Settings changed. Refresh and retry.", 409);
    await c.audit(event);
  }
  api.post("/profile", async (req, res) => {
    const profile = company.parse(req.body);
    if (profile.website) validateURL(profile.website);
    await change(req, { profile }, "Company facts updated");
    res.json({ ok: true });
  });
  api.post("/preview", throttle(10), async (req, res) =>
    res.json(await preview(text(1800).parse(req.body.url))),
  );
  api.post("/sources", async (req, res) => {
    const d = z
      .object({
        id: text(90).optional(),
        title: text(130).min(1),
        text: text(24000).min(1),
        url: text(1800).default(""),
      })
      .parse(req.body);
    if (d.url) validateURL(d.url);
    const sources = req.owner.sources.filter((s) => s.id !== d.id);
    if (sources.length >= 60)
      fail("Limit of 60 sources. Edit an existing source.");
    sources.unshift({ ...d, id: d.id || token(), updated: new Date() });
    await change(req, { sources }, "Knowledge approved");
    res.json({ ok: true });
  });
  api.delete("/sources/:id", async (req, res) => {
    await change(
      req,
      { sources: req.owner.sources.filter((s) => s.id !== req.params.id) },
      "Source removed",
    );
    res.json({ ok: true });
  });
  api.post("/mode", async (req, res) => {
    const { mode, limit, confirmed } = z
      .object({
        mode: z.enum(["off", "draft", "auto"]),
        limit: z.number().int().min(1).max(500),
        confirmed: z.boolean().optional(),
      })
      .parse(req.body);
    if (
      mode !== "off" &&
      (!cfg.gemini || !(await c.boxes.findOne({ enabled: true })))
    )
      fail("Set a Gemini API key and enable at least one mailbox first.");
    if (
      mode === "auto" &&
      (!confirmed ||
        (!["description", "hours", "services", "contact", "address"].some(
          (k) => req.owner.profile[k],
        ) &&
          !req.owner.sources.length))
    )
      fail("Add public facts and confirm live sending first.");
    await change(req, { mode, limit }, "Automation • " + mode);
    res.json({ ok: true });
  });
  api.post("/gmail/connect", throttle(10), async (req, res) =>
    res.json({ url: await startGoogle(c, cfg, req.sid) }),
  );
  api.get("/gmail/callback", async (req, res) => {
    try {
      await finishGoogle(c, cfg, req.sid, req.query);
      res.redirect(cfg.origin + "/?gmail=connected#mailboxes");
    } catch (e) {
      res.redirect(
        cfg.origin + "/?error=" + encodeURIComponent(reason(e)) + "#mailboxes",
      );
    }
  });
  api.post("/mailbox", throttle(24), async (req, res) => {
    const { address, action } = z
      .object({
        address: z.email(),
        action: z.enum(["enable", "disable", "disconnect", "sync", "older"]),
      })
      .parse(req.body);
    const b = await c.boxes.findOne({ _id: address });
    if (!b) fail("Mailbox unavailable.", 404);
    if (action === "sync" || action === "older")
      return res.json({
        note:
          (await engine.sync(address, action === "older")) +
          " messages imported.",
      });
    if (action === "disconnect") {
      await c.boxes.deleteOne({ _id: address });
      const ok = await revoke(cfg, b).catch(() => false);
      await c.audit("Mailbox disconnected", address);
      return res.json({
        note: ok
          ? "Google access revoked. Local history retained."
          : "Local token removed. Revoke access in your Google account too.",
      });
    }
    if (
      action === "enable" &&
      req.owner.mode === "auto" &&
      req.body.confirmed !== true
    )
      fail("Confirm live sending for this mailbox.");
    await c.boxes.updateOne(
      { _id: address },
      {
        $set: {
          enabled: action === "enable",
          epoch: token(),
          leaseUntil: null,
          connected: new Date(),
        },
      },
    );
    await c.audit("Mailbox automation • " + action, address);
    res.json({ ok: true });
  });
  api.get("/mail", async (req, res) => {
    const { filter, q, box, page } = z
      .object({
        filter: text(30).default("all"),
        q: text(100).default(""),
        box: text(254).default(""),
        page: z.coerce.number().int().min(1).max(10000).default(1),
      })
      .parse(req.query);
    const where = {};
    if (box) where.box = box;
    if (filter === "demo") where.source = "demo";
    else if (filter === "reply")
      Object.assign(where, {
        source: "gmail",
        status: { $in: ["inbox", "review", "draft", "approved", "failed"] },
      });
    else if (filter === "review")
      where.status = { $in: ["review", "failed", "unknown"] };
    else if (filter === "draft") where.status = { $in: ["draft", "approved"] };
    else if (filter !== "all") where.status = filter;
    if (q) {
      const r = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      where.$or = ["subject", "from", "name", "body", "sentBody"].map((k) => ({
        [k]: { $regex: r, $options: "i" },
      }));
    }
    const list = await c.mail
      .find(where, { projection: { body: 0, draft: 0, sentBody: 0, refs: 0 } })
      .sort(filter === "sent" ? { sentAt: -1 } : { received: -1 })
      .skip((page - 1) * 25)
      .limit(25)
      .toArray();
    res.json({ list, count: await c.mail.countDocuments(where) });
  });
  api.get("/mail/:id", async (req, res) => {
    const m = await c.mail.findOne({ _id: req.params.id });
    if (!m) fail("Unknown message.", 404);
    const history = await c.mail
      .find({ box: m.box, thread: m.thread })
      .sort({ received: 1 })
      .toArray();
    res.json({ m, history });
  });
  api.post("/demo", throttle(20), async (req, res) => {
    const d = z
      .object({
        from: z.email(),
        subject: text(300).min(1),
        body: text(12000).min(1),
      })
      .parse(req.body);
    const _id = token(),
      p = screen(d);
    await c.mail.insertOne({
      ...d,
      _id,
      box: "Sandbox",
      thread: _id,
      gid: _id,
      source: "demo",
      status: p.skip ? "skipped" : "inbox",
      reason: p.reason || "Demo • never sent",
      rev: 0,
      received: new Date(),
    });
    res.json({ id: _id });
  });
  api.post("/mail/:id", throttle(40), async (req, res) => {
    const { action, rev, draft } = z
      .object({
        action: z.enum([
          "generate",
          "save",
          "approve",
          "dismiss",
          "send",
          "reconcile",
        ]),
        draft: text(16000).optional(),
        rev: z.number().int().optional(),
      })
      .parse(req.body);
    const id = req.params.id;
    if (action === "generate") await engine.draft(id);
    else if (action === "reconcile") await engine.reconcile(id);
    else if (action === "send") await engine.deliver(id, false, rev);
    else await engine.edit(id, rev, action, draft);
    res.json({ ok: true });
  });
  api.get("/bulk", async (req, res) => {
    const rows = await c.bulk.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]).toArray();
    res.json(Object.fromEntries(rows.map((x) => [x._id, x.n])));
  });
  api.post("/bulk", async (req, res) => {
    const d = z
      .object({
        box: z.email(),
        subject: text(300).min(1).regex(/^[^\r\n]*$/),
        text: text(16000).min(1),
        to: z.array(z.string().max(254)).min(1).max(1000),
      })
      .parse(req.body);
    if (!(await c.boxes.findOne({ _id: d.box }))) fail("Mailbox unavailable.", 404);
    const stopped = new Set(
      await c.mail.distinct("from", { $or: [{ subject: /^stop$/i }, { body: /^\s*stop\b/i }] }),
    );
    const to = [...new Set(d.to.map((x) => x.trim().toLowerCase()))].filter(
      (x) => z.email().safeParse(x).success && !stopped.has(x),
    );
    const { box, subject, text: body } = d;
    if (to.length)
      await c.bulk.insertMany(
        to.map((x) => ({ _id: token(), box, to: x, subject, text: body, status: "queued", at: new Date() })),
      );
    await c.audit("Bulk email queued", to.length + " recipients");
    res.json({ queued: to.length });
  });
  api.delete("/bulk", async (req, res) => {
    await c.bulk.deleteMany({ status: { $in: ["queued", "failed"] } });
    res.json({ ok: true });
  });
  api.use((req, res) => res.status(404).json({ error: "Page not found." }));
  const dist = fileURLToPath(new URL("../../frontend/dist/", import.meta.url));
  app.use(express.static(dist));
  app.get("/{*path}", (req, res) => res.sendFile(dist + "index.html"));
  app.use((e, req, res, next) => {
    if (e instanceof z.ZodError)
      return res.status(400).json({
        error:
          "Check " +
          (e.issues[0].path.join(".") || "input") +
          " — " +
          e.issues[0].message,
      });
    if (e.code === 11000)
      return res.status(409).json({ error: "Already registered." });
    if (e.type === "entity.too.large")
      return res.status(413).json({ error: "Request too large." });
    res.status(e.public ? e.status : 500).json({ error: reason(e) });
  });
  return app;
}
