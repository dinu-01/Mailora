import { token, fail, reason, hash } from "./lib.js";
import { generate, screen } from "./ai.js";
import {
  collect,
  compose,
  composeBulk,
  google,
  parseMessage,
  identity,
} from "./gmail.js";
const now = () => new Date();
const plus = (ms) => new Date(Date.now() + ms);
const busy = ["sending", "sent", "unknown", "thinking", "skipped", "archived"];
const eligible = (o, b, m) =>
  b?.enabled &&
  ["auto", "draft"].includes(o.mode) &&
  m.version === o.version &&
  m.epoch === b.epoch &&
  m.received >= o.activated &&
  m.received >= b.connected &&
  m.received > plus(-24 * 3600e3);

// Only already-sent automatic exchanges in this same mailbox are usable context.
// No manual messages, unseen participants, loose subject matching or forwarded mail.
function chain(m, rows) {
  const stop = {
    hold: "Check the sender and earlier messages in this conversation.",
  };
  if (!m.followUp || !m.parent || !rows.length) return stop;
  const ids = [],
    conversation = [];
  for (const row of rows) {
    if (
      row.box !== m.box ||
      row.epoch !== m.epoch ||
      row.thread !== m.thread ||
      row.source !== "gmail" ||
      row.from !== m.from ||
      row.replyTo !== m.replyTo ||
      row.status !== "sent" ||
      !row.auto ||
      !row.outId ||
      !row.gid ||
      !row.sentBody ||
      !row.body ||
      !row.sentAt ||
      row.received > m.received ||
      row.mid === m.mid
    )
      return stop;
    ids.push(row.gid, row.outId);
    conversation.push({
      body: row.body,
      sentBody: row.sentBody,
    });
  }
  if (new Set([...ids, m.gid]).size !== ids.length + 1) return stop;
  if (
    rows
      .slice(-3)
      .some(
        (row) => row.body.trim().toLowerCase() === m.body.trim().toLowerCase(),
      )
  )
    return { hold: "Repeated message. Check for a reply loop." };
  return { contextIds: ids, conversation: conversation.slice(-3) };
}
function matchesThread(m, messages) {
  if (!m.followUp)
    return (
      messages.length === 1 &&
      messages[0]?.id === m.gid &&
      !m.contextIds?.length
    );
  const ids = m.contextIds;
  if (
    !Array.isArray(ids) ||
    ids.length < 2 ||
    ids.length % 2 ||
    messages.length !== ids.length + 1 ||
    messages.at(-1)?.id !== m.gid
  )
    return false;
  if (
    !ids.every((id, i) => {
      const msg = messages[i],
        labels = msg?.labelIds || [];
      return (
        msg?.id === id &&
        !labels.some((x) => ["SPAM", "DRAFT", "TRASH"].includes(x)) &&
        labels.includes("SENT") === (i % 2 === 1)
      );
    })
  )
    return false;
  const parent = messages
    .at(-2)
    .payload?.headers?.find(
      (x) => x.name.toLowerCase() === "message-id",
    )?.value;
  return !!parent && parent.trim() === m.parent;
}

export function engine(c, cfg, { provider = google, ai = generate } = {}) {
  let timer, active;
  async function sync(addr, older = false) {
    const lease = token();
    const box = await c.boxes.findOneAndUpdate(
      {
        _id: addr,
        $or: [{ leaseUntil: { $lt: now() } }, { leaseUntil: null }],
      },
      { $set: { lease, leaseUntil: plus(120000) } },
      { returnDocument: "after" },
    );
    if (!box) fail("Mailbox unavailable or already syncing.", 409);
    const where = { _id: addr, epoch: box.epoch, lease };
    let count = 0;
    try {
      const api = await provider(cfg, box);
      const own = await c.boxes.distinct("_id");
      const changes = await collect(
        box,
        api,
        async (id, old) => {
          if (
            await c.mail.findOne(
              { box: addr, gid: id },
              { projection: { _id: 1 } },
            )
          )
            return;
          if (
            !(
              await c.boxes.updateOne(where, {
                $set: { leaseUntil: plus(120000) },
              })
            ).matchedCount
          )
            fail("Mailbox changed during sync.", 409);
          let msg;
          try {
            msg = await api(
              "messages/" + encodeURIComponent(id) + "?format=raw",
            );
          } catch (e) {
            if (e.status === 404) return;
            throw e;
          }
          let m;
          try {
            m = await parseMessage(msg, addr, own);
          } catch {
            m = {
              box: addr,
              gid: id,
              received: now(),
              thread: msg.threadId,
              subject: "Unreadable email",
              from: "",
              body: "Open in Gmail to review.",
              block: "Could not parse email",
            };
          }
          if (!m) return;
          if (m.block || screen(m).skip) {
            // Suppress likely verification codes in both text and subject.
            if (
              /\b(verification|otp|confirm|password|security code|passcode|pin code)\b|\b\d{6}\b/i.test(
                m.subject + " " + m.body,
              )
            ) {
              m.block = "Security message. Open the original in Gmail.";
              m.subject = "Security notification";
              m.body = "Sensitive content withheld.";
            }
          }
          const p = screen(m),
            owner = await c.get();
          Object.assign(m, {
            _id: token(),
            source: "gmail",
            epoch: box.epoch,
            version: owner.version,
            updated: now(),
            due: now(),
            rev: 0,
          });
          const ready = !old && eligible(owner, box, m);
          m.status = p.skip
            ? "skipped"
            : !ready
              ? "inbox"
              : m.hold
                ? "review"
                : "queued";
          m.reason =
            (p.skip ? p.reason : m.hold) ||
            (ready
              ? "Waiting for AI"
              : "Manual only • imported or automation paused");
          const stored = await c.mail.updateOne(
            { box: addr, gid: id },
            { $setOnInsert: m },
            { upsert: true },
          );
          count += stored.upsertedCount;
        },
        older,
      );
      await c.boxes.updateOne(where, {
        $set: {
          ...changes,
          last: now(),
          error: "",
          next: plus(cfg.sync * 1000),
          leaseUntil: null,
        },
      });
      if (count) await c.audit("Inbox synced", count + " new • " + addr);
      return count;
    } catch (e) {
      await c.boxes.updateOne(where, {
        $set: {
          error: reason(e),
          next: plus(Math.max(60, cfg.sync) * 1000),
          leaseUntil: null,
        },
      });
      throw e;
    }
  }
  async function draft(id, scheduled = false) {
    const m = await c.mail.findOneAndUpdate(
      {
        _id: id,
        status: scheduled ? "queued" : { $nin: [...busy, "ready", "queued"] },
      },
      {
        $set: { status: "thinking", scheduledTask: scheduled, updated: now() },
        $inc: { rev: 1 },
      },
      { returnDocument: "after" },
    );
    if (!m) fail("Message is unavailable or already being processed.", 409);
    const where = { _id: id, status: "thinking", rev: m.rev };
    let result;
    const owner = await c.get();
    try {
      if (screen(m).skip)
        result = { status: "skipped", reason: screen(m).reason };
      else if (
        scheduled &&
        !eligible(owner, await c.boxes.findOne({ _id: m.box }), m)
      )
        result = { status: "review", reason: "Automation settings changed" };
      else {
        // Never provide unrelated history to the model. Check the Gmail
        // reply parent and exact participants before using any earlier text.
        if (m.followUp && m.source === "gmail" && !m.hold) {
          const rows = await c.mail
            .find({ box: m.box, thread: m.thread, _id: { $ne: id } })
            .project({
              box: 1,
              epoch: 1,
              thread: 1,
              source: 1,
              from: 1,
              replyTo: 1,
              status: 1,
              auto: 1,
              outId: 1,
              gid: 1,
              sentBody: 1,
              body: 1,
              sentAt: 1,
              received: 1,
              mid: 1,
            })
            .sort({ received: 1 })
            .toArray();
          Object.assign(m, chain(m, rows));
          if (!m.hold) {
            const b = await c.boxes.findOne({ _id: m.box, epoch: m.epoch });
            if (!b) m.hold = "Mailbox changed. Check Gmail.";
            else {
              const api = await provider(cfg, b);
              const thread = await api(
                "threads/" +
                  encodeURIComponent(m.thread) +
                  "?format=metadata&metadataHeaders=Message-ID",
              );
              if (!matchesThread(m, thread.messages || []))
                m.hold = "Unverified Gmail conversation or parent message.";
            }
          }
        }
        const route = screen(m);
        const a =
          route.review && scheduled
            ? { automatic: false, reason: route.reason }
            : await ai(cfg, owner, m, m.hold ? [] : m.conversation || []);
        const complete =
          !m.followUp ||
          (a.fullyAnswered === true &&
            a.category === "answer" &&
            m.contextIds?.length > 0);
        const permitted =
          scheduled &&
          owner.mode === "auto" &&
          a.automatic === true &&
          a.draft?.trim() &&
          !a.skip &&
          !route.review &&
          complete;
        result = {
          ...a,
          contextIds: m.contextIds || [],
          status: a.skip
            ? "skipped"
            : permitted
              ? "ready"
              : scheduled && owner.mode === "auto"
                ? "review"
                : "draft",
          reason: permitted
            ? "Ready for automatic send"
            : route.reason || a.reason,
          aiVersion: owner.version,
        };
      }
    } catch (e) {
      const attempts = (m.attempts || 0) + 1,
        retry = scheduled && attempts < 3;
      await c.mail.updateOne(where, {
        $set: {
          status: retry ? "queued" : "failed",
          attempts,
          due: plus(attempts * 60000),
          reason: reason(e),
          updated: now(),
        },
      });
      if (!scheduled) throw e;
      return;
    }
    const out = await c.mail.findOneAndUpdate(
      where,
      { $set: { ...result, updated: now() } },
      { returnDocument: "after" },
    );
    if (out?.status === "ready") await deliver(id, true);
    return out;
  }
  async function edit(id, rev, action, text) {
    const status = { approve: "approved", save: "draft", dismiss: "archived" }[
      action
    ];
    if (!status || !Number.isInteger(rev) || (!text && action !== "dismiss"))
      fail("Enter a reply or dismiss this message.");
    const row = await c.mail.findOneAndUpdate(
      { _id: id, rev, status: { $nin: [...busy, "ready", "queued"] } },
      {
        $set: {
          status,
          ...(action !== "dismiss" ? { draft: text } : {}),
          updated: now(),
          reason:
            action === "approve"
              ? "Approved by owner"
              : action === "save"
                ? "Edited by owner"
                : "Dismissed by owner",
        },
        $inc: { rev: 1 },
      },
      { returnDocument: "after" },
    );
    if (!row) fail("Message changed. Refresh and try again.", 409);
    return row;
  }
  async function deliver(id, auto = false, rev) {
    if (!auto && !Number.isInteger(rev))
      fail("Refresh and approve the latest draft.");
    const identifier = "<" + token() + "@mailora.invalid>";
    const m = await c.mail.findOneAndUpdate(
      {
        _id: id,
        source: "gmail",
        status: auto ? "ready" : "approved",
        ...(auto ? { automatic: true } : { rev }),
      },
      {
        $set: { status: "sending", updated: now(), identifier, auto },
        $inc: { rev: 1 },
      },
      { returnDocument: "after" },
    );
    if (!m) fail("Already handled or not approved.", 409);
    const where = { _id: id, status: "sending", identifier };
    let submitted = false;
    try {
      const b = await c.boxes.findOne({ _id: m.box }),
        o = await c.get();
      if (!b || !m.draft?.trim() || !m.replyTo || !m.mid || screen(m).skip)
        fail("No eligible reply target or mailbox.", 409);
      const own = await c.boxes.distinct("_id");
      if (own.some((x) => identity(x) === identity(m.replyTo)))
        fail("Cannot reply to a connected mailbox.", 409);
      if (
        auto &&
        (!eligible(o, b, m) ||
          o.mode !== "auto" ||
          screen(m).review ||
          (m.followUp && (!m.fullyAnswered || m.category !== "answer")) ||
          m.aiVersion !== o.version)
      )
        fail("Automation changed. Review this draft.", 409);
      const api = await provider(cfg, b);
      const thread = await api(
        "threads/" +
          encodeURIComponent(m.thread) +
          "?format=metadata&metadataHeaders=Message-ID",
      );
      const last = thread.messages?.at(-1);
      if (
        !last ||
        last.id !== m.gid ||
        !last.labelIds?.includes("INBOX") ||
        last.labelIds.some((x) =>
          ["SPAM", "TRASH", "SENT", "DRAFT"].includes(x),
        )
      )
        fail("Thread changed or a reply already exists. Check Gmail.", 409);
      const payload = await compose(m, m.draft, auto, identifier);
      if (auto) {
        if (!matchesThread(m, thread.messages))
          fail(
            "Conversation changed or could not be verified. Check Gmail.",
            409,
          );
        const day = now().toISOString().slice(0, 10);
        // Reserve a slot only while the daily total is below the saved limit.
        // Competing requests at the limit cannot create a second counter.
        const counterId = "day:" + day;
        try {
          await c.limits.updateOne(
            { _id: counterId, count: { $lt: o.limit } },
            { $inc: { count: 1 }, $setOnInsert: { expires: plus(3 * 864e5) } },
            { upsert: true },
          );
        } catch (e) {
          if (e.code === 11000)
            fail(
              "Daily automatic send limit reached. Review this reply or wait for the next UTC day for new messages.",
              409,
            );
          throw e;
        }
        // Reserve the inbound Message-ID rather than silencing the sender for 15 minutes.
        // The previous Gmail reply ID can be consumed only once. Verified
        // replies have a separate claim from unrelated new threads.
        const key = m.followUp
          ? "parent:" + hash(m.box + "|" + m.contextIds.at(-1))
          : "message:" +
            hash(JSON.stringify([m.box, identity(m.replyTo), m.mid]));
        const interval = 2 * 86400000;
        try {
          await c.limits.updateOne(
            { _id: key, until: { $lt: now() } },
            {
              $set: { until: plus(interval), expires: plus(interval + 300000) },
            },
            { upsert: true },
          );
        } catch (e) {
          if (e.code === 11000) {
            await c.limits.updateOne(
              { _id: counterId, count: { $gt: 0 } },
              { $inc: { count: -1 } },
            );
            fail(
              m.followUp
                ? "Already replied to this conversation. Check Gmail."
                : "Already handled this message ID. Check Gmail.",
              409,
            );
          }
          throw e;
        }
      }
      if (
        !(await c.boxes.findOne({ _id: m.box, epoch: b.epoch })) ||
        (auto &&
          !(await c.owner.findOne({
            _id: "company",
            mode: "auto",
            version: o.version,
          })))
      )
        fail("Automation or connection changed.", 409);
      if (!(await c.mail.findOne(where))) fail("Send claim expired.", 409);
      submitted = true;
      const sent = await api("messages/send", payload);
      if (!sent.id) fail("Missing Gmail confirmation.");
      await c.mail.updateOne(where, {
        $set: {
          status: "sent",
          outId: sent.id,
          sentAt: now(),
          sentBody: m.draft,
          reason: auto
            ? m.fallback
              ? "Automatic clarification"
              : m.followUp
                ? "Automatic follow-up"
                : "Automatic reply"
            : "Sent by owner",
          updated: now(),
        },
      });
      await c.audit(
        auto ? "Automatic reply sent" : "Approved reply sent",
        m.box,
      );
    } catch (e) {
      const status = submitted ? "unknown" : "review";
      const message = submitted
        ? "Delivery unconfirmed. Check Gmail Sent before taking any action."
        : reason(e);
      await c.mail.updateOne(where, {
        $set: { status, reason: message, updated: now() },
      });
      if (!auto) fail(message, 409);
    }
  }
  async function reconcile(id) {
    const m = await c.mail.findOne({ _id: id, status: "unknown" });
    if (!m) fail("No unconfirmed reply.", 409);
    const b = await c.boxes.findOne({ _id: m.box });
    if (!b) fail("Reconnect Gmail first.");
    const api = await provider(cfg, b);
    const t = await api(
      "threads/" +
        encodeURIComponent(m.thread) +
        "?format=metadata&metadataHeaders=Message-ID",
    );
    const sent = t.messages?.find(
      (x) =>
        x.labelIds?.includes("SENT") &&
        x.payload?.headers?.some(
          (h) =>
            h.name.toLowerCase() === "message-id" && h.value === m.identifier,
        ),
    );
    if (!sent)
      fail(
        "No exact match yet. Check Gmail Sent manually. No retry was made.",
        409,
      );
    await c.mail.updateOne(
      { _id: id, status: "unknown" },
      {
        $set: {
          status: "sent",
          outId: sent.id,
          sentBody: m.draft,
          sentAt: new Date(+sent.internalDate),
          reason: "Confirmed in Gmail",
          updated: now(),
        },
      },
    );
  }
  let pause = 0;
  async function bulk() {
    await c.bulk.updateMany(
      { status: "sending", at: { $lt: plus(-300000) } },
      { $set: { status: "failed", error: "Unconfirmed. Check Gmail Sent." } },
    );
    if (Date.now() < pause) return;
    const used = await c.bulk.countDocuments({
      status: "sent",
      at: { $gt: plus(-864e5) },
    });
    if (used >= cfg.bulkDaily) return;
    const row = await c.bulk.findOneAndUpdate(
      { status: "queued" },
      { $set: { status: "sending", at: now() } },
      { returnDocument: "after" },
    );
    if (!row) return;
    let set = { status: "sent" };
    try {
      const b = await c.boxes.findOne({ _id: row.box });
      if (!b) fail("Mailbox disconnected.");
      const api = await provider(cfg, b);
      await api("messages/send", await composeBulk(row));
    } catch (e) {
      const quota = [403, 429].includes(e.status);
      if (quota) pause = Date.now() + 36e5;
      set = { status: quota ? "queued" : "failed", error: reason(e) };
    }
    await c.bulk.updateOne({ _id: row._id }, { $set: { ...set, at: now() } });
  }
  async function tick() {
    if (!(await c.get())) return;
    await c.mail.updateMany(
      { status: "sending", updated: { $lt: plus(-5 * 60000) } },
      {
        $set: {
          status: "unknown",
          reason: "Send interrupted. Check Gmail Sent.",
        },
      },
    );
    // Retry preparation once only for jobs explicitly created by this worker.
    // A send claim moves status to "sending" atomically before Gmail is contacted.
    // Manual, legacy and ambiguous jobs are never requeued here.
    const cutoff = plus(-5 * 60000);
    const recovered = await c.mail.updateMany(
      {
        status: { $in: ["ready", "thinking"] },
        updated: { $lt: cutoff },
        source: "gmail",
        scheduledTask: true,
        recoveryCount: { $exists: false },
        identifier: { $exists: false },
        outId: { $exists: false },
        sentAt: { $exists: false },
      },
      {
        $set: {
          status: "queued",
          due: now(),
          updated: now(),
          reason: "Retrying interrupted reply preparation",
        },
        $inc: { rev: 1, recoveryCount: 1 },
      },
    );
    if (recovered.modifiedCount)
      await c.audit(
        "Retrying interrupted reply preparation",
        String(recovered.modifiedCount),
      );
    await c.mail.updateMany(
      {
        status: { $in: ["ready", "thinking"] },
        updated: { $lt: plus(-5 * 60000) },
      },
      {
        $set: {
          status: "review",
          reason: "Job interrupted. Check before sending.",
        },
      },
    );
    const boxes = await c.boxes.find({ next: { $lte: now() } }).toArray();
    for (const b of boxes)
      try {
        await sync(b._id);
      } catch {
        /* sync records the redacted failure for the dashboard */
      }
    const tasks = await c.mail
      .find({ status: "queued", due: { $lte: now() } })
      .sort({ received: 1 })
      .limit(10)
      .toArray();
    for (const m of tasks)
      try {
        await draft(m._id, true);
      } catch {
        /* competing worker, or state already saved */
      }
    await bulk();
    await c.owner.updateOne({ _id: "company" }, { $set: { heartbeat: now() } });
  }
  function start() {
    const run = () => {
      if (!active)
        active = tick()
          .catch(() => console.error("Worker cycle interrupted"))
          .finally(() => (active = null));
    };
    timer = setInterval(run, 5000);
    run();
  }
  async function stop() {
    clearInterval(timer);
    await active;
  }
  return { tick, start, stop, sync, draft, edit, deliver, reconcile };
}
