import React, { useState, useEffect, useId } from "react";
import {
  X,
  ArrowRight,
  ShieldCheck,
  Mail,
  LockKeyhole,
  Check,
  Eye,
  EyeOff,
} from "lucide-react";
export async function api(path, data, method) {
  const res = await fetch("/api" + path, {
    headers: { "Content-Type": "application/json", "X-Mailora": "1" },
    method: method || (data ? "POST" : "GET"),
    body: data ? JSON.stringify(data) : undefined,
  });
  const out = await res
    .json()
    .catch(() => ({ error: "Check that the API is running." }));
  if (!res.ok) {
    if (res.status === 401 && path !== "/login")
      window.dispatchEvent(new Event("expired"));
    throw Error(out.error || "Could not finish. Please retry.");
  }
  return out;
}
export function Brand() {
  return (
    <div className="brand">
      <svg width="36" height="36" viewBox="0 0 42 42">
        <path d="M2 10L21 17 40 4 32 33 20 24 11 35 8 21Z" fill="#ac8aff" />
        <path d="M2 10L21 17 40 4 16 24Z" fill="#f7edff" />
        <path d="M16 24L40 4 20 28 11 35Z" fill="#8250ec" />
        <path d="M19 23L40 4 32 33Z" fill="#c8a7ff" />
      </svg>
      Mailora
    </div>
  );
}
export function Flight() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <svg
      className="flight"
      viewBox="0 0 680 230"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id}>
          <stop stopColor="#8265ff" stopOpacity="0" />
          <stop offset=".32" stopColor="#a087ff" />
          <stop offset=".65" stopColor="#ffbcdb" />
          <stop offset="1" stopColor="#ffae86" />
        </linearGradient>
        <radialGradient id={id + "g"}>
          <stop stopColor="#d29eff" stopOpacity=".65" />
          <stop offset="1" stopColor="#a455ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="454" cy="116" rx="203" ry="152" fill={"url(#" + id + "g)"} />
      {Array.from({ length: 31 }, (_, i) => (
        <path
          key={i}
          stroke={"url(#" + id + ")"}
          opacity={0.24 + i * 0.016}
          strokeWidth=".8"
          fill="none"
          d={
            "M -50 " +
            (123 + i * 4) +
            " C 170 " +
            (68 + i * 6) +
            " 224 " +
            (335 - i * 10) +
            " 410 " +
            (153 - i * 1.6) +
            " S 570 " +
            (82 + i * 7) +
            " 765 " +
            (-110 + i * 5)
          }
        />
      ))}
      <path
        className="trail"
        d="M20 20 Q155 240 282 158 C405 82 244 75 294 143 S437 112 462 96"
        stroke="#fff8"
        strokeWidth="1.5"
        strokeDasharray="5 7"
        fill="none"
      />
      {[
        [353, 54],
        [580, 116],
        [198, 131],
        [436, 180],
        [612, 44],
        [339, 192],
      ].map(([x, y], i) => (
        <path
          key={x}
          className="star"
          style={{ animationDelay: i * 0.6 + "s" }}
          d="M0 -8Q0 0 -7 0Q0 0 0 8Q0 0 7 0Q0 0 0 -8"
          fill="#fff"
          transform={
            "translate(" + x + " " + y + ") scale(" + (i % 2 ? 0.6 : 1) + ")"
          }
        />
      ))}
      <g className="plane">
        <path d="M389 73L546 28 465 104Z" fill="#fff" />
        <path d="M465 104L440 147 443 94 546 28Z" fill="#b295ff" />
        <path d="M440 147L476 117 461 99Z" fill="#7353c9" />
        <path d="M461 99L546 28 511 140Z" fill="#f5ddff" />
        <path d="M500 131L546 28 511 140Z" fill="#ffccda" />
      </g>
    </svg>
  );
}
export const when = (x) =>
  x
    ? new Date(x).toLocaleString("en-GB", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Waiting for sync";
export const nav = (page, id) => {
  location.hash = page + (id ? "/" + encodeURIComponent(id) : "");
};
export function Avatar({ name = "" }) {
  const t = name.trim() || "Unknown";
  return (
    <span className={"avatar c" + (t.charCodeAt(0) % 5)}>
      {t
        .split(/[ .@]+/)
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export const labels = {
  inbox: "Received",
  draft: "Draft",
  approved: "Approved",
  ready: "Ready",
  failed: "Failed",
  unknown: "Unconfirmed",
  skipped: "Filtered",
  thinking: "Writing",
  queued: "Queued",
  sent: "Sent",
  review: "Review",
  sending: "Sending",
  archived: "Archived",
};
export const badge = (m) => (
  <span className={"tag " + m.status}>
    {m.status === "sent" && m.auto
      ? "AI replied"
      : labels[m.status] || m.status}
  </span>
);
export function Field({ label, k, f, set, area, ...props }) {
  const Tag = area ? "textarea" : "input";
  return (
    <label>
      {label}
      <Tag
        rows={area || undefined}
        value={f[k] || ""}
        onChange={(e) => set({ ...f, [k]: e.target.value })}
        {...props}
      />
    </label>
  );
}
export function Modal({ close, title, children }) {
  useEffect(() => {
    function esc(e) {
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="dialog card pad stack"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
export function Login({ installed, onLogin }) {
  const [f, set] = useState({}),
    [err, error] = useState(""),
    [busy, wait] = useState(false),
    [show, toggle] = useState(false);
  async function submit(e) {
    e.preventDefault();
    wait(true);
    error("");
    try {
      await api(installed ? "/login" : "/setup", f);
      await onLogin();
    } catch (e) {
      error(e.message);
    } finally {
      wait(false);
    }
  }
  const field = (label, k, props) => (
    <Field {...{ label, k, f, set }} required {...props} />
  );
  return (
    <main className="entrance">
      <section className="poster">
        <Brand />
        <div className="copy">
          <div className="kicker">SELF-HOSTED EMAIL WORKSPACE</div>
          <h1>
            Every reply,
            <br />
            in your voice.
          </h1>
          <p>
            Bring your inboxes, company knowledge and AI replies together in one
            private workspace.
          </p>
        </div>
        <Flight />
        <span className="row">
          <ShieldCheck /> Your infrastructure · Your controls
        </span>
      </section>
      <section className="formside">
        <form onSubmit={submit} className="stack">
          <div className="mark">
            <Mail />
          </div>
          <div>
            <h1>{installed ? "Welcome back" : "Set up your company"}</h1>
            <p>
              {installed
                ? "Sign in to your email workspace."
                : "Create the owner login for this installation."}
            </p>
          </div>
          {!installed && (
            <>
              {field("Setup token", "setupToken", {
                type: "password",
                autoComplete: "off",
                placeholder: "SETUP_TOKEN from backend/.env",
              })}
              {field("Company name", "name", {
                maxLength: 130,
                placeholder: "Your business name",
              })}
            </>
          )}
          {field("Owner email", "email", {
            type: "email",
            autoComplete: "username",
            placeholder: "owner@company.com",
          })}
          <div className="secret">
            {field("Password", "password", {
              minLength: installed ? 1 : 12,
              type: show ? "text" : "password",
              autoComplete: installed ? "current-password" : "new-password",
              placeholder: installed
                ? "Your password"
                : "12+ characters, up to 72 bytes",
            })}
            <button
              className="icon"
              type="button"
              aria-label="Show or hide password"
              onClick={() => toggle(!show)}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {!installed && (
            <>
              {field("Website · optional", "website", {
                type: "url",
                placeholder: "https://company.com",
                required: false,
              })}
              {field("Business description · optional", "description", {
                area: 3,
                required: false,
                maxLength: 50000,
                placeholder:
                  "What does your company offer? Add up to 50,000 characters.",
              })}
            </>
          )}
          {err && (
            <div role="alert" className="warn">
              {err}
            </div>
          )}
          <button className="primary large" disabled={busy}>
            {busy ? "Please wait…" : installed ? "Sign in" : "Create workspace"}
            <ArrowRight />
          </button>
          <small className="row">
            <LockKeyhole size={14} />
            {installed
              ? "Forgot your password? Ask your server owner to reset it."
              : "Gmail connection and automatic replies start off."}
          </small>
        </form>
      </section>
    </main>
  );
}
