import { simpleParser } from "mailparser";
import MailComposer from "nodemailer/lib/mail-composer/index.js";
import { convert } from "html-to-text";
import { open, seal, hash, token, fail } from "./lib.js";
const scopes = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
];
const tokenUrl = "https://oauth2.googleapis.com/token";
const gmailRoot = "https://gmail.googleapis.com/gmail/v1/users/me/";
const form = (url, body) =>
  fetch(url, {
    method: "POST",
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
async function grant(cfg, values) {
  const r = await form(tokenUrl, {
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    ...values,
  });
  if (!r.ok)
    fail(
      "Google authorization failed (" +
        r.status +
        "). Check the Web client credentials, consent and reconnect.",
      502,
    );
  return r.json();
}
export async function startGoogle(c, cfg, sid) {
  if (!cfg.clientId || !cfg.clientSecret)
    fail("Add the Google Web client credentials in backend/.env and restart.");
  const state = token(),
    verifier = token();
  await c.oauth.insertOne({
    _id: hash(state),
    sid,
    verifier,
    expires: new Date(Date.now() + 600000),
  });
  return (
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      access_type: "offline",
      prompt: "consent select_account",
      scope: scopes.join(" "),
      client_id: cfg.clientId,
      redirect_uri: cfg.callback,
      response_type: "code",
      state,
      code_challenge: hash(verifier),
      code_challenge_method: "S256",
    })
  );
}
export async function finishGoogle(c, cfg, sid, { state, code }) {
  if (typeof state !== "string" || typeof code !== "string")
    fail("Google authorization cancelled.");
  const login = await c.oauth.findOneAndDelete({
    _id: hash(state),
    sid,
    expires: { $gt: new Date() },
  });
  if (!login) fail("OAuth session expired. Connect again.");
  const auth = await grant(cfg, {
    code,
    code_verifier: login.verifier,
    grant_type: "authorization_code",
    redirect_uri: cfg.callback,
  });
  if (
    !auth.refresh_token ||
    !scopes.every((x) => auth.scope?.split(" ").includes(x))
  )
    fail("Grant both read and send permissions, then reconnect.");
  const profile = await request(auth.access_token, "profile");
  const addr = profile.emailAddress.toLowerCase();
  const prior = await c.boxes.findOne({ _id: addr });
  await c.boxes.updateOne(
    { _id: addr },
    {
      $set: {
        secret: seal(cfg.key, auth.refresh_token, addr),
        enabled: false,
        connected: new Date(),
        epoch: token(),
        leaseUntil: null,
        error: "",
        next: new Date(),
      },
      $setOnInsert: { created: new Date() },
    },
    { upsert: true },
  );
  await c.audit(prior ? "Mailbox reconnected" : "Mailbox connected", addr);
}
export async function revoke(cfg, box) {
  const r = await form("https://oauth2.googleapis.com/revoke", {
    token: open(cfg.key, box.secret, box._id),
  });
  return r.ok;
}
async function request(access, path, body) {
  const r = await fetch(gmailRoot + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + access,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(25000),
    redirect: "error",
  });
  if (!r.ok)
    fail(
      "Gmail HTTP " +
        r.status +
        ". " +
        ([401, 403].includes(r.status)
          ? "Check permissions and reconnect."
          : "Check mailbox access or quota."),
      r.status,
    );
  return r.json();
}
export async function google(cfg, b) {
  let refresh;
  try {
    refresh = open(cfg.key, b.secret, b._id);
  } catch {
    fail("Mailbox key changed. Reconnect this account.");
  }
  const auth = await grant(cfg, {
    refresh_token: refresh,
    grant_type: "refresh_token",
  });
  return (path, body) => request(auth.access_token, path, body);
}
export const clean = (s) =>
  String(s || "")
    .replace(
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u034f\u200b\u2060\ufeff]/g,
      "",
    )
    .replace(/[ \u2007\t]{2,}/g, " ")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
const plain = (html) =>
  convert(html, {
    wordwrap: false,
    selectors: [
      { selector: "img", format: "skip" },
      { selector: "a", options: { ignoreHref: true } },
      { selector: "style", format: "skip" },
    ],
  });
const safeAddr = (a) =>
  typeof a === "string" &&
  /^[a-zA-Z0-9_+.%'-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(a) &&
  a.length < 255;
const mid = /^<[^<>\s]{1,500}>$/;
export function identity(a = "") {
  const [local, domain] = a.toLowerCase().split("@");
  return (
    local
      .split("+")[0]
      .replace(
        ["gmail.com", "googlemail.com"].includes(domain) ? /\./g : /$/,
        "",
      ) +
    "@" +
    (domain === "googlemail.com" ? "gmail.com" : domain)
  );
}
function currentReply(body) {
  const lines = body.split("\n");
  const q = lines.findIndex((l) => /^\s*>/.test(l));
  if (q < 0) return { body };
  // Inline answers may be interleaved with the quoted text. Don't discard them.
  if (lines.slice(q).some((l) => l.trim() && !/^\s*>/.test(l)))
    return { body, hold: "Inline or mixed quoted replies need review." };
  let top = lines.slice(0, q).join("\n").trim();
  top = top
    .replace(
      /(?:^|\n)On [^\n]{1,280}(?:\n(?!On )[^\n]{1,280}){0,2} wrote:\s*$/i,
      "",
    )
    .trim();
  if (!top) return { body, hold: "No clear new text in the reply." };
  return { body: top };
}

export async function parseMessage(msg, box, own) {
  const labels = msg.labelIds || [];
  if (
    !labels.includes("INBOX") ||
    labels.some((x) => ["SENT", "DRAFT", "TRASH", "SPAM"].includes(x))
  )
    return null;
  const base = {
    box,
    gid: msg.id,
    thread: msg.threadId,
    received: new Date(Number(msg.internalDate)),
    subject: "(No subject)",
    from: "",
    name: "",
    body: "",
    replyTo: "",
    mid: "",
  };
  if (!msg.raw || msg.raw.length > 11000000)
    return {
      ...base,
      block: "Large message. View in Gmail.",
      body: "This message exceeds the local size limit.",
    };
  const p = await simpleParser(Buffer.from(msg.raw, "base64url"), {
    skipImageLinks: true,
    skipHtmlToText: true,
    skipTextToHtml: true,
    maxHtmlLengthToParse: 1000000,
  });
  const h = (k) => String(p.headers.get(k) || "");
  const single = (x) =>
    x?.value?.length === 1 && safeAddr(x.value[0].address)
      ? x.value[0].address.toLowerCase()
      : "";
  const sender = single(p.from),
    recipient = p.replyTo ? single(p.replyTo) : sender;
  const raw = p.text || p.html || "";
  const fullBody = clean(
    /<\/?(div|p|br|html|body|table|span)\b/i.test(raw) ? plain(raw) : raw,
  );
  const subject =
    clean(p.subject)
      .replace(/[\r\n]/g, " ")
      .slice(0, 350) || base.subject;
  const followUp = Boolean(
    p.inReplyTo || p.references || /^re\s*:/i.test(subject),
  );
  const parent = mid.test(p.inReplyTo || "") ? p.inReplyTo : "";
  const { body, hold: quotedHold } = followUp
    ? currentReply(fullBody)
    : { body: fullBody };
  const list = p.headerLines.some((x) =>
    /^(list-|x-auto-response-suppress|x-autoreply|x-autorespond|feedback-id)/i.test(
      x.key,
    ),
  );
  const automated =
    (h("auto-submitted") && !/^no$/i.test(h("auto-submitted"))) ||
    /bulk|list|junk|auto_reply/i.test(h("precedence")) ||
    list;
  const auth =
    p.headerLines.find(
      (x) =>
        x.key === "authentication-results" &&
        /^authentication-results:\s*mx\.google\.com;/i.test(x.line),
    )?.line || "";
  const to = single(p.to);
  const messageId = mid.test(p.messageId || "") ? p.messageId : "";
  let block = "",
    hold = "";
  if (!sender || !recipient || !messageId || !body)
    block = "Missing safe recipient, message ID or body";
  else if (
    own.some((x) =>
      [identity(sender), identity(recipient)].includes(identity(x)),
    )
  )
    block = "Own mailbox";
  else if (
    automated ||
    /no[._-]?reply|mailer[-_.]?daemon|do[._-]?not[._-]?reply|postmaster|newsletter|notification[s]?@/i.test(
      sender + " " + recipient,
    ) ||
    labels.some((k) =>
      ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_FORUMS"].includes(k),
    )
  )
    block = "Automated or bulk mail";
  else if (
    recipient !== sender ||
    !to ||
    identity(to) !== identity(box) ||
    p.cc ||
    p.bcc
  )
    hold = "Multiple recipients or different Reply-To";
  else if (p.attachments?.length || body.length > 12000)
    hold = "Attachment or long message";
  else if (!/\bdmarc=pass\b/i.test(auth) || labels.includes("CATEGORY_UPDATES"))
    hold = "Check sender authenticity or update category";
  else if (
    /^(?:re:\s*)*fw(?:d)?\s*:/i.test(subject) ||
    /^-{2,}\s*(?:forwarded message|original message)/im.test(body)
  )
    hold = "Forwarded message needs review";
  else if (quotedHold) hold = quotedHold;
  else if (followUp && !parent) hold = "No verified parent message";
  return {
    ...base,
    from: sender,
    name: clean(p.from?.value?.[0]?.name).slice(0, 100),
    subject,
    mid: messageId,
    followUp,
    parent,
    replyTo: recipient,
    body: body.slice(0, 12000),
    block,
    hold,
    refs: [p.references || []]
      .flat()
      .filter((x) => mid.test(x))
      .slice(-8),
  };
}
export async function compose(m, text, auto, identifier) {
  if (
    !safeAddr(m.replyTo) ||
    !safeAddr(m.box) ||
    !mid.test(m.mid) ||
    !mid.test(identifier)
  )
    fail("Invalid email addressing.");
  const mail = new MailComposer({
    from: m.box,
    to: m.replyTo,
    subject: /^re:/i.test(m.subject) ? m.subject : "Re: " + m.subject,
    inReplyTo: m.mid,
    references: [...(m.refs || []), m.mid],
    messageId: identifier,
    headers: auto
      ? { "Auto-Submitted": "auto-replied", "X-Auto-Response-Suppress": "All" }
      : {},
    text,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    threadId: m.thread,
    raw: (await mail.compile().build()).toString("base64url"),
  };
}
// Read the latest batch for first setup, then advance by Gmail history.
// A cursor is committed only after local inserts succeed.
export async function collect(box, api, ingest, older = false) {
  const ids = new Set();
  let cursor = box.history,
    olderPage = box.olderPage;
  if (older) {
    if (!olderPage) fail("No older page available.");
    const page = await api(
      "messages?labelIds=INBOX&maxResults=25&pageToken=" +
        encodeURIComponent(olderPage),
    );
    for (const m of page.messages || []) await ingest(m.id, true);
    return { olderPage: page.nextPageToken || "" };
  }
  if (cursor) {
    let page = "";
    try {
      do {
        const r = await api(
          "history?" +
            new URLSearchParams({
              startHistoryId: box.history,
              maxResults: "200",
              ...(page ? { pageToken: page } : {}),
            }),
        );
        for (const h of r.history || []) {
          for (const x of h.messagesAdded || []) ids.add(x.message.id);
          for (const x of h.labelsAdded || [])
            if (x.labelIds.includes("INBOX")) ids.add(x.message.id);
        }
        page = r.nextPageToken;
        cursor = r.historyId;
      } while (page);
    } catch (e) {
      if (e.status !== 404) throw e;
      cursor = null;
      ids.clear();
    }
  }
  if (!cursor) {
    cursor = (await api("profile")).historyId;
    let page = "",
      n = 0;
    do {
      const r = await api(
        "messages?" +
          new URLSearchParams({
            labelIds: "INBOX",
            maxResults: box.history ? "100" : "25",
            ...(page ? { pageToken: page } : {}),
          }),
      );
      for (const m of r.messages || []) ids.add(m.id);
      page = r.nextPageToken;
      n++;
    } while (box.history && page && n < 10);
    olderPage = page || "";
  }
  for (const id of ids) await ingest(id, false);
  return { history: cursor, olderPage };
}
export async function composeBulk({ box, to, subject, text }) {
  const mail = new MailComposer({
    from: box,
    to,
    subject,
    text: text + "\n\n--\nReply STOP to stop receiving these emails.",
    headers: { "List-Unsubscribe": "<mailto:" + box + "?subject=STOP>" },
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return { raw: (await mail.compile().build()).toString("base64url") };
}
