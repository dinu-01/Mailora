import React, { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { Field, api } from "./shared";

export function Bulk({ w, rev, act, busy }) {
  const [f, set] = useState({ box: "", to: "", subject: "", text: "" });
  const [s, put] = useState({});

  useEffect(() => {
    let active = true;
    api("/bulk")
      .then((data) => {
        if (active) put(data);
      })
      .catch(() => {
        if (active) put({ error: "Unable to load the email queue." });
      });
    return () => {
      active = false;
    };
  }, [rev]);

  const list = [
    ...new Set(f.to.split(/[\s,;<>]+/).filter((x) => x.includes("@"))),
  ];
  const box = f.box || w.boxes[0]?.address || "";

  const send = (e) => {
    e.preventDefault();
    if (busy || !box || !list.length) return;
    act(async () => {
      if (!confirm("Send this email to " + list.length + " addresses from " + box + "?")) {
        return;
      }
      let n = 0;
      for (let i = 0; i < list.length; i += 1000) {
        const to = list.slice(i, i + 1000);
        const result = await api("/bulk", {
          box,
          subject: f.subject,
          text: f.text,
          to,
        });
        n += result.queued;
      }
      set({ ...f, to: "" });
      return { note: n + " emails queued." };
    });
  };

  const stop = () =>
    act(async () => {
      await api("/bulk", undefined, "DELETE");
      return { note: "Queue cleared." };
    });

  const field = (label, k, props) => (
    <Field {...{ label, k, f, set }} required {...props} />
  );

  return (
    <form className="card pad stack" onSubmit={send}>
      <label>
        Send from
        <select
          value={box}
          onChange={(e) => set({ ...f, box: e.target.value })}
        >
          {w.boxes.map((b) => (
            <option key={b.address} value={b.address}>
              {b.address}
            </option>
          ))}
        </select>
      </label>

      {field("Recipients (" + list.length + ")", "to", {
        area: 8,
        placeholder: "Paste addresses, one per line or separated by commas",
      })}
      {field("Subject", "subject", { maxLength: 300 })}
      {field("Message", "text", { area: 8, maxLength: 16000 })}

      <small>
        Send only to people who agreed to hear from you. A “Reply STOP” line is added.
      </small>
      {s.error ? (
        <small role="alert">{s.error}</small>
      ) : (
        <small>
          Queued: {s.queued || 0}, sent: {s.sent || 0}, failed: {s.failed || 0}
        </small>
      )}

      <div className="actions">
        <button type="button" disabled={busy} onClick={stop}>
          Stop and clear queue
        </button>
        <button type="submit" className="primary" disabled={busy || !box || !list.length}>
          <Send /> Send to all
        </button>
      </div>
    </form>
  );
}

export default Bulk;
