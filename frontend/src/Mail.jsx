import React, { useState, useEffect } from "react";
import {
  Send,
  Sparkles,
  ArrowLeft,
  Search,
  Check,
  MailOpen,
  ChevronLeft,
  ChevronRight,
  Archive,
  RefreshCw,
  Inbox,
} from "lucide-react";
import { Field, Modal, api, nav, when, Avatar, badge } from "./shared";
export function Demo({ act, close, busy }) {
  const [f, set] = useState({
    from: "customer@example.com",
    subject: "Opening hours",
    body: "Hello, what are your usual opening hours? Thank you.",
  });
  return (
    <Modal title="New demo email" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            const d = await api("/demo", f);
            close();
            nav("demo", d.id);
          });
        }}
      >
        <p>
          Demo messages cannot be sent. Generating a draft uses your Gemini
          account.
        </p>
        {["from", "subject", "body"].map((k, i) => (
          <Field
            key={k}
            {...{ k, f, set }}
            required
            label={["From", "Subject", "Message"][i]}
            type={i === 0 ? "email" : "text"}
            area={i === 2 ? 6 : 0}
          />
        ))}
        <button className="primary" disabled={busy}>
          Add demo email
        </button>
      </form>
    </Modal>
  );
}
function Conversation({ item, page, act, busy, refresh }) {
  const { m, history } = item;
  const [draft, set] = useState(m.draft || "");
  useEffect(() => set(m.draft || ""), [m.draft, m.rev, m.status]);
  const send = (action) =>
    act(async () => {
      if (
        action === "send" &&
        !confirm(
          "Send this exact reply from " + m.box + " to " + m.replyTo + " now?",
        )
      )
        return;
      if (
        action === "generate" &&
        draft &&
        !confirm("Replace your current draft with a new Gemini reply?")
      )
        return;
      await api("/mail/" + m._id, { action, rev: m.rev, draft });
      refresh();
      return {
        note:
          action === "send"
            ? "Gmail accepted your reply."
            : action === "approve"
              ? "Saved and approved."
              : action === "generate"
                ? "Message processed."
                : "Updated.",
      };
    });
  const editable = ["inbox", "review", "draft", "approved", "failed"].includes(
    m.status,
  );
  return (
    <article className="conversation card">
      <section className="threadTop stack">
        <div className="between">
          <button className="link" onClick={() => nav(page)}>
            <ArrowLeft /> Back to list
          </button>
          {badge(m)}
        </div>
        <h2>{m.subject}</h2>
        <small>{m.source === "demo" ? "Demo · sending disabled" : m.box}</small>
      </section>
      {history.map((x) => (
        <section
          className={"letter " + (x._id !== m._id ? "earlier" : "")}
          key={x._id}
        >
          <div className="row">
            <Avatar name={x.name || x.from} />
            <div className="grow">
              <strong>{x.name || x.from || "Unknown sender"}</strong>
              <small>{x.name ? x.from : ""}</small>
            </div>
            <small>{when(x.received)}</small>
          </div>
          <p className="message">{x.body}</p>
          {x.status === "archived" && x.draft && (
            <div className="outgoing">
              <b>Archived draft</b>
              <p className="message">{x.draft}</p>
            </div>
          )}
          {x.sentBody && (
            <div className="outgoing">
              <div className="between">
                <b className="row">
                  {x.auto ? <Sparkles /> : <Send />}
                  {x.auto ? "AI reply" : "Sent reply"}
                </b>
                <small>{when(x.sentAt)}</small>
              </div>
              <small>To {x.replyTo || x.from}</small>
              <p className="message">{x.sentBody}</p>
            </div>
          )}
          {x._id !== m._id && !x.sentBody && (
            <button className="link" onClick={() => nav(page, x._id)}>
              View message <ChevronRight />
            </button>
          )}
        </section>
      ))}
      <div className="pad stack">
        {m.reason && (
          <div
            className={
              ["failed", "unknown", "review"].includes(m.status)
                ? "warn"
                : "notice"
            }
          >
            {m.reason}
          </div>
        )}
        {m.sources?.length > 0 && (
          <small>Sources · {m.sources.join(" · ")}</small>
        )}
        {m.source === "demo" && m.status === "draft" && (
          <div className="notice">
            {m.automatic
              ? "Matches a routine reply. Gmail sender and thread checks still apply."
              : "Would need owner review."}
          </div>
        )}
        {m.status === "unknown" && (
          <button disabled={busy} onClick={() => send("reconcile")}>
            <RefreshCw /> Check Gmail Sent
          </button>
        )}
        {editable && (
          <>
            <div className="between wrap">
              <b>Reply {m.source === "demo" ? "preview" : "to " + m.replyTo}</b>
              <button
                className="tinted"
                disabled={busy}
                onClick={() => send("generate")}
              >
                <Sparkles />
                {m.draft ? "Regenerate" : "Generate Gemini draft"}
              </button>
            </div>
            {m.replyTo && m.replyTo !== m.from && (
              <div className="warn">
                Reply-To differs from the sender. Check the recipient.
              </div>
            )}
            <textarea
              rows={Math.max(6, Math.min(14, draft.split("\n").length + 2))}
              maxLength={16000}
              aria-label="Reply text"
              placeholder="Write a reply, or generate one from your company facts…"
              value={draft}
              onChange={(e) => set(e.target.value)}
            />
            <div className="actions">
              <button disabled={busy} onClick={() => send("dismiss")}>
                <Archive /> Dismiss
              </button>
              <button
                disabled={busy || !draft.trim()}
                onClick={() => send("save")}
              >
                Save draft
              </button>
              {m.status === "approved" && m.draft === draft ? (
                m.source === "gmail" ? (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() => send("send")}
                  >
                    <Send /> Send approved reply
                  </button>
                ) : (
                  <small>Demo approved · no delivery</small>
                )
              ) : (
                <button
                  className="primary"
                  disabled={busy || !draft.trim()}
                  onClick={() => send("approve")}
                >
                  <Check /> Save &amp; approve
                </button>
              )}
            </div>
            <small>
              Generating shares the subject, message and selected company facts
              with Gemini.
            </small>
          </>
        )}
      </div>
    </article>
  );
}
export function Mail({ page, id, w, rev, act, busy, demo, report }) {
  const [search, type] = useState(""),
    [addr, filter] = useState(""),
    [n, turn] = useState(1),
    [list, update] = useState(null),
    [detail, open] = useState(null),
    [stamp, tick] = useState(0);
  const refresh = () => tick((x) => x + 1);
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        api(
          "/mail?" +
            new URLSearchParams({
              page: n,
              filter: page === "inbox" ? "all" : page,
              q: search,
              box: addr,
            }),
        )
          .then((d) => {
            if (live) update(d);
          })
          .catch((e) => report(e.message)),
      search ? 220 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [page, n, search, addr, rev, stamp]);
  useEffect(() => {
    if (!id) {
      open(null);
      return;
    }
    let live = true;
    api("/mail/" + id)
      .then((d) => {
        if (live) open(d);
      })
      .catch((e) => report(e.message));
    return () => {
      live = false;
    };
  }, [id, rev, stamp]);
  return (
    <div className={"mails " + (id ? "reading" : "")}>
      <section className="card mailList">
        <div className="listHead stack">
          <div className="search">
            <Search />
            <input
              aria-label="Search messages"
              placeholder="Search messages"
              value={search}
              onChange={(e) => {
                type(e.target.value);
                turn(1);
              }}
            />
          </div>
          <select
            aria-label="Filter mailbox"
            value={addr}
            onChange={(e) => {
              filter(e.target.value);
              turn(1);
            }}
          >
            <option value="">All mailboxes</option>
            {w.boxes.map((b) => (
              <option key={b.address}>{b.address}</option>
            ))}
          </select>
          <div className="between">
            <small>
              {list?.count ?? "…"} {list?.count === 1 ? "message" : "messages"}
            </small>
            <div className="row">
              <button
                className="icon"
                aria-label="Previous page"
                disabled={n === 1}
                onClick={() => turn(n - 1)}
              >
                <ChevronLeft />
              </button>
              {n}
              <button
                className="icon"
                aria-label="Next page"
                disabled={n * 25 >= list?.count}
                onClick={() => turn(n + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        </div>
        {list?.list.map((m) => (
          <button
            className={"mailrow " + (id === m._id ? "chosen" : "")}
            key={m._id}
            onClick={() => nav(page, m._id)}
          >
            <div className="between">
              <strong>{m.name || m.from || "Unknown sender"}</strong>
              <small>{when(page === "sent" ? m.sentAt : m.received)}</small>
            </div>
            <span>{m.subject}</span>
            <div className="row">
              {badge(m)}
              <small>{m.source === "demo" ? "Demo" : m.box}</small>
            </div>
          </button>
        ))}
        {!list?.list.length && (
          <div className="empty">
            <Inbox />
            <p>{list ? "No matching mail yet." : "Loading…"}</p>
          </div>
        )}
      </section>
      {id ? (
        detail?.m?._id === id ? (
          <Conversation
            key={id}
            {...{ act, busy, page, refresh }}
            item={detail}
          />
        ) : (
          <div className="card empty">
            <button onClick={() => nav(page)}>Back to list</button>Loading
            message…
          </div>
        )
      ) : (
        <section className="card empty placeholder">
          <MailOpen />
          <h2>Choose a conversation</h2>
          <p>Read a customer message and its replies together.</p>
          <button onClick={demo}>Try a demo email</button>
        </section>
      )}
    </div>
  );
}
