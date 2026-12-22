import React, { useState, useEffect } from "react";
import {
  Globe,
  Plus,
  RefreshCw,
  Mail,
  Check,
  Trash2,
  PenLine,
  Pause,
  ShieldCheck,
  Sparkles,
  Send,
  Power,
  LockKeyhole,
  Copy,
  ExternalLink,
  ChevronRight,
  Download,
  ArrowRight,
} from "lucide-react";
import { Field, Modal, api, nav, when } from "./shared";
const prevent = (e, fn) => {
  e.preventDefault();
  fn();
};
export function Knowledge({ w, busy, act }) {
  const [f, set] = useState(w.profile),
    [entry, edit] = useState(null),
    [url, type] = useState(""),
    [links, found] = useState([]);
  const save = () => act(() => api("/profile", f));
  const read = (link) =>
    act(async () => {
      const d = await api("/preview", { url: link });
      const { title, text, url, links } = d;
      found(links);
      edit({ title, text, url, id: w.sources.find((x) => x.url === url)?.id });
    });
  const field = (label, k, area, placeholder, maxLength) => (
    <Field
      {...{ label, k, area, f, set, placeholder, maxLength }}
      required={k === "name"}
    />
  );
  const publish = () =>
    act(async () => {
      await api("/sources", entry);
      edit(null);
      return { note: "Approved for use in replies." };
    });
  return (
    <div className="split">
      <form className="card pad stack" onSubmit={(e) => prevent(e, save)}>
        <h2>Company profile</h2>
        <p>
          Use public, customer-ready facts. Write one complete answer per line.
          Gemini can select these lines for automatic replies.
        </p>
        {field("Company name", "name", 0, "Company name", 130)}
        {field("Website", "website", 0, "https://company.com", 1500)}
        {field(
          "Business description · up to 50,000 characters",
          "description",
          7,
          "What does your business do? Who do you serve?",
          50000,
        )}
        {field(
          "Services",
          "services",
          4,
          "We offer regular maintenance and vehicle inspections.",
          16000,
        )}
        {field(
          "Opening hours",
          "hours",
          2,
          "We are open Monday to Friday, 9 am to 5 pm.",
          2000,
        )}
        {field("Location", "address", 2, "Our office is located at…", 1000)}
        {field(
          "Public contact details",
          "contact",
          2,
          "You can reach us at…",
          1000,
        )}
        {field(
          "Email signature",
          "signature",
          3,
          "Your company name is the default.",
          500,
        )}
        {field(
          "Writing preferences for drafts",
          "instructions",
          2,
          "Friendly and concise. Avoid jargon.",
          2000,
        )}
        <button className="primary" disabled={busy}>
          Save company facts
        </button>
      </form>
      <div className="stack">
        <section className="card pad stack">
          <div className="row">
            <Globe />
            <h2>Read a website</h2>
          </div>
          <p>
            Import a public HTTPS page your company controls. Review and edit
            the extracted text before it becomes a source.
          </p>
          <input
            aria-label="Page URL"
            value={url}
            placeholder={f.website || "https://company.com/services"}
            onChange={(e) => type(e.target.value)}
          />
          <button
            disabled={busy || !(url || f.website)}
            className="tinted"
            onClick={() => read(url || f.website)}
          >
            Preview page <ArrowRight />
          </button>
          {links.length > 0 && (
            <>
              <small>More pages on this site</small>
              {links.map((x) => (
                <button
                  className="link url"
                  key={x}
                  disabled={busy}
                  onClick={() => {
                    type(x);
                    read(x);
                  }}
                >
                  {x}
                </button>
              ))}
            </>
          )}
        </section>
        <section className="card pad stack">
          <div className="between">
            <h2>Approved sources</h2>
            <button
              className="primary"
              onClick={() => edit({ title: "", text: "", url: "" })}
            >
              <Plus /> Add
            </button>
          </div>
          {!w.sources.length && (
            <p>
              Add FAQs, policies or website pages. Keep private information out
              of public answers.
            </p>
          )}
          {w.sources.map((s) => (
            <div key={s.id} className="source stack">
              <b>{s.title}</b>
              <small>
                {s.url || "Manual entry"} · {when(s.updated)}
              </small>
              <p>
                {s.text.slice(0, 165)}
                {s.text.length > 165 ? "…" : ""}
              </p>
              <div className="actions">
                <button onClick={() => edit(s)}>
                  <PenLine /> Edit
                </button>
                {s.url && (
                  <button onClick={() => read(s.url)} disabled={busy}>
                    <RefreshCw /> Refresh
                  </button>
                )}
                <button
                  className="danger"
                  onClick={() =>
                    confirm("Remove this source from future replies?") &&
                    act(() => api("/sources/" + s.id, null, "DELETE"))
                  }
                >
                  <Trash2 /> Remove
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
      {entry && (
        <Modal
          title={entry.id ? "Update source" : "Review source"}
          close={() => edit(null)}
        >
          <form className="stack" onSubmit={(e) => prevent(e, publish)}>
            {entry.url && <small>{entry.url}</small>}
            <Field
              label="Title"
              f={entry}
              set={edit}
              k="title"
              required
              maxLength={130}
            />
            <Field
              label="Public reply facts"
              f={entry}
              set={edit}
              k="text"
              required
              maxLength={24000}
              area={12}
            />
            <small>
              Remove navigation, unverified claims and private details. Approved
              lines can be sent word for word. Website previews include up to
              24,000 characters.
            </small>
            <button className="primary" disabled={busy}>
              <Check /> Approve &amp; save
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Config({ w, report }) {
  return (
    <div className="card pad stack">
      <h2>Connection settings</h2>
      <p>
        Register this exact redirect URI on the company’s Google OAuth Web
        client.
      </p>
      <div className="code row">
        <code>{w.callback}</code>
        <button
          className="icon"
          aria-label="Copy callback"
          onClick={() =>
            navigator.clipboard
              .writeText(w.callback)
              .then(() => report("Copied redirect URI", true))
              .catch(() => report("Select and copy the URI."))
          }
        >
          <Copy />
        </button>
      </div>
      <div className="between">
        Google client{" "}
        <span className={"tag " + (w.google ? "sent" : "review")}>
          {w.google ? "Configured" : "Missing"}
        </span>
      </div>
      <div className="between">
        Gemini key{" "}
        <span className={"tag " + (w.gemini ? "sent" : "review")}>
          {w.gemini ? "Configured" : "Missing"}
        </span>
      </div>
      <small>
        Model · {w.model}
        <br />
        Presence checks only. Use company-approved Gemini data terms for real
        email. Edit backend/.env on your server and restart to update
        credentials.
      </small>
      <a
        href="https://console.cloud.google.com/auth/clients"
        target="_blank"
        rel="noreferrer"
        className="link"
      >
        Google OAuth clients <ExternalLink />
      </a>
    </div>
  );
}
export function Mailboxes(p) {
  const { w, busy, act } = p;
  const job = (address, action) =>
    act(async () => {
      if (
        action === "disconnect" &&
        !confirm(
          "Disconnect " +
            address +
            " and revoke Google access? Local history is retained.",
        )
      )
        return;
      if (
        action === "enable" &&
        w.mode === "auto" &&
        !confirm(
          "Allow live automatic replies for future eligible mail in " +
            address +
            "?",
        )
      )
        return;
      return api("/mailbox", { address, action, confirmed: true });
    });
  return (
    <div className="split">
      <div className="stack">
        <section className="card pad stack">
          <h2>Company Gmail accounts</h2>
          <p>
            Each mailbox syncs in the background, even when automatic replies
            are paused. The first sync imports up to 25 recent messages. Enable
            each address separately for automation.
          </p>
          <button
            className="primary"
            disabled={busy || !w.google}
            onClick={() =>
              act(async () => {
                const d = await api("/gmail/connect", {});
                location.assign(d.url);
              })
            }
          >
            <Plus /> Connect Gmail
          </button>
          <small>
            Only connect mailboxes this company authorizes. Read and send
            permissions are requested. Replying starts off.
          </small>
        </section>
        {w.boxes.map((b) => (
          <section className="card pad stack" key={b.address}>
            <div className="row">
              <span className="tile c0">
                <Mail />
              </span>
              <div className="grow">
                <b>{b.address}</b>
                <small>Last sync · {when(b.last)}</small>
              </div>
            </div>
            {b.error && <div className="warn">{b.error}</div>}
            <div className="between">
              <strong>Use in automation</strong>
              <button
                className={"switch " + (b.enabled ? "on" : "")}
                role="switch"
                aria-label={"Automation for " + b.address}
                aria-checked={b.enabled}
                disabled={busy}
                onClick={() => job(b.address, b.enabled ? "disable" : "enable")}
              >
                <i />
              </button>
            </div>
            <div className="actions">
              <button disabled={busy} onClick={() => job(b.address, "sync")}>
                <RefreshCw /> Sync now
              </button>
              {b.canLoad && (
                <button disabled={busy} onClick={() => job(b.address, "older")}>
                  <Download /> Load older
                </button>
              )}
              <button
                disabled={busy}
                className="danger"
                onClick={() => job(b.address, "disconnect")}
              >
                Disconnect
              </button>
            </div>
          </section>
        ))}
      </div>
      <Config {...p} />
    </div>
  );
}
export function Automation({ w, act, busy, demo }) {
  const [mode, select] = useState(w.mode),
    [limit, set] = useState(w.limit);
  useEffect(() => {
    select(w.mode);
    set(w.limit);
  }, [w.mode, w.limit]);
  const save = (m) =>
    act(async () => {
      if (
        m === "auto" &&
        !confirm(
          "Start live replies to future eligible customers on enabled mailboxes? Check your company facts and test with a mailbox you control first.",
        )
      )
        return;
      return api("/mode", {
        mode: m,
        limit: m === "off" ? w.limit : Number(limit),
        confirmed: true,
      });
    });
  return (
    <div className="split">
      <section className="card pad stack">
        <div className="between">
          <h2>Reply mode</h2>
          <span className="tag draft">Current · {w.mode}</span>
        </div>
        {[
          [
            Pause,
            "off",
            "Manual",
            "Keep syncing. Generate and send each reply yourself.",
          ],
          [
            PenLine,
            "draft",
            "AI drafts",
            "Draft routine replies in the background. You approve and send.",
          ],
          [
            Sparkles,
            "auto",
            "Auto reply",
            "Reply to each customer's first email without a click.",
          ],
        ].map(([Icon, k, title, body]) => (
          <button
            key={k}
            aria-pressed={k === mode}
            className={"choice " + (k === mode ? "chosen" : "")}
            onClick={() => select(k)}
          >
            <Icon />
            <div className="grow">
              <b>{title}</b>
              <p>{body}</p>
            </div>
            <i />
          </button>
        ))}
        <label>
          Daily automatic send limit · across all mailboxes
          <input
            type="number"
            value={limit}
            onChange={(e) => set(e.target.value)}
            min={1}
            max={500}
          />
        </label>
        <p>
          Incoming customer messages and relevant business facts are sent to
          Gemini for processing in the two AI modes. Only future mail on enabled
          addresses is eligible.
        </p>
        <div className="actions">
          <button
            disabled={busy}
            className="primary"
            onClick={() => save(mode)}
          >
            Apply mode <ArrowRight />
          </button>
          {w.mode !== "off" && (
            <button
              disabled={busy}
              className="danger"
              onClick={() => save("off")}
            >
              <Power /> Pause now
            </button>
          )}
        </div>
        <small>
          Pausing stops new automatic sends. An email already submitted to Gmail
          cannot be recalled.
        </small>
      </section>
      <div className="stack">
        <section className="card pad stack">
          <h2>Routing rules</h2>
          {[
            [
              Send,
              "Routine inquiries",
              "Gemini answers a customer's first email using your company facts.",
            ],
            [
              ShieldCheck,
              "Needs review",
              "Follow-ups, attachments, unverified senders and group emails wait for you.",
            ],
            [
              LockKeyhole,
              "Filtered",
              "Detected security codes, bulk mail, own addresses and automatic notifications are excluded.",
            ],
          ].map(([I, t, d]) => (
            <div className="row rule" key={t}>
              <I />
              <div>
                <b>{t}</b>
                <p>{d}</p>
              </div>
            </div>
          ))}
          <small>
            One automatic reply per sender every 15 minutes. The daily counter
            resets at midnight UTC. Filters can make mistakes.
          </small>
        </section>
        <section className="card pad stack">
          <h2>Test before activation</h2>
          <p>
            Use a demo inquiry to check the answer. Next test Gmail with an
            address you control.
          </p>
          <button onClick={demo}>New demo email</button>
          <button onClick={() => nav("mailboxes")}>
            Manage mailboxes <ChevronRight />
          </button>
        </section>
      </div>
    </div>
  );
}
export function Settings(p) {
  const [f, set] = useState({});
  return (
    <div className="split">
      <div className="stack">
        <section className="card pad stack">
          <h2>Company owner</h2>
          <b>{p.w.email}</b>
          <form
            className="stack"
            onSubmit={(e) =>
              prevent(e, () =>
                p.act(async () => {
                  await api("/password", f);
                  set({});
                  return { note: "Password updated." };
                }),
              )
            }
          >
            <Field
              {...{ f, set }}
              k="current"
              label="Current password"
              type="password"
              required
            />
            <Field
              {...{ f, set }}
              k="password"
              label="New password · at least 12 characters"
              type="password"
              required
              minLength={12}
            />
            <button disabled={p.busy}>Change password</button>
          </form>
        </section>
        <section className="card pad stack">
          <h2>Company data</h2>
          <p>
            Mail and reply history stay in this installation’s MongoDB until the
            company removes them. Disconnecting Gmail removes the local
            connection. Imported history remains.
          </p>
          <small>
            No vendor account or analytics trackers. Your own server
            administrator can access this deployment. Gemini and Gmail are
            external services.
          </small>
        </section>
      </div>
      <Config {...p} />
    </div>
  );
}
export function ActivityLog({ w }) {
  return (
    <section className="card pad stack">
      <h2>Activity log</h2>
      <p>
        Recent setup changes, syncs and replies. Last worker check ·{" "}
        {when(w.heartbeat)}
      </p>
      {w.logs.map((x) => (
        <div className="between source" key={x._id}>
          <div>
            <b>{x.event}</b>
            <small>{x.detail}</small>
          </div>
          <small>{when(x.at)}</small>
        </div>
      ))}
    </section>
  );
}
