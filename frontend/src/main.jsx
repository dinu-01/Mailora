import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Inbox,
  Send,
  FilePenLine,
  ScanEye,
  Filter,
  FlaskConical,
  BookOpen,
  Mail,
  Workflow,
  Settings as Cog,
  Activity,
  Sun,
  Moon,
  Menu,
  LogOut,
  Plus,
  CheckCircle2,
  TriangleAlert,
  RefreshCw,
  X,
  ShieldCheck,
  Reply,
  Megaphone,
} from "lucide-react";
import Bulk from "./Bulk.jsx";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import { api, nav, Brand, Avatar, Login } from "./shared";
import { Mail as MailPage, Demo } from "./Mail";
import { Overview } from "./Overview";
import {
  Knowledge,
  Mailboxes,
  Automation,
  Settings,
  ActivityLog,
} from "./Controls";
const groups = [
  [
    "Workspace",
    ["overview", LayoutDashboard, "Overview", Overview],
    ["inbox", Inbox, "Inbox"],
    ["reply", Reply, "To reply"],
    ["bulk", Megaphone, "Bulk send", Bulk],
    ["review", ScanEye, "Needs review"],
    ["draft", FilePenLine, "Drafts"],
    ["sent", Send, "Sent"],
    ["skipped", Filter, "Filtered"],
    ["demo", FlaskConical, "Demo inbox"],
  ],
  [
    "Configuration",
    ["knowledge", BookOpen, "Knowledge", Knowledge],
    ["mailboxes", Mail, "Mailboxes", Mailboxes],
    ["automation", Workflow, "Automation", Automation],
    ["activity", Activity, "Activity", ActivityLog],
    ["settings", Cog, "Settings", Settings],
  ],
];
const pages = groups.flatMap((x) => x.slice(1));
const route = () => location.hash.slice(1).split("/");
function Workspace({ logout }) {
  const [w, set] = useState(),
    [latest, put] = useState([]),
    [path, go] = useState(route),
    [rev, bump] = useState(0),
    [busy, wait] = useState(false),
    [menu, show] = useState(false),
    [modal, display] = useState(false),
    [msg, pop] = useState(),
    [dark, theme] = useState(() => localStorage.theme === "dark");
  const seq = useRef(0),
    timer = useRef(0);
  const [page, Icon, title, View] =
    pages.find((p) => p[0] === path[0]) || pages[0];
  const report = (message, ok = false) => {
    pop({ message, ok });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => pop(null), ok ? 3500 : 9000);
  };
  async function load() {
    const request = ++seq.current;
    const [data, items] = await Promise.all([api("/workspace"), api("/mail")]);
    if (request !== seq.current) return;
    set(data);
    put(items.list);
    bump((x) => x + 1);
  }
  useEffect(() => {
    const hash = () => {
      go(route());
      show(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", hash);
    const q = new URLSearchParams(location.search);
    if (q.has("gmail") || q.has("error")) {
      report(
        q.get("error") || "Mailbox connected. Enable it when ready.",
        !q.has("error"),
      );
      history.replaceState(null, "", "/" + location.hash);
    }
    const refresh = () => load().catch((e) => report(e.message));
    refresh();
    const interval = setInterval(() => {
      if (!document.hidden) refresh();
    }, 12000);
    return () => {
      clearInterval(interval);
      clearTimeout(timer.current);
      window.removeEventListener("hashchange", hash);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);
  async function act(fn) {
    if (busy) return;
    wait(true);
    try {
      const r = await fn();
      if (r) report(r.note || "Saved successfully.", true);
    } catch (e) {
      report(e.message);
    } finally {
      await load().catch((e) => report(e.message));
      wait(false);
    }
  }
  if (!w)
    return (
      <div className="empty">
        <RefreshCw className="spin" />
        {msg?.message || "Opening workspace…"}
      </div>
    );
  const demo = () => display(true);
  const props = { w, latest, rev, busy, act, report, demo, page, id: path[1] };
  const count =
    (w.stats.review || 0) + (w.stats.unknown || 0) + (w.stats.failed || 0);
  const bad = w.boxes.find((x) => x.error);
  const stale =
    w.boxes.length &&
    (!w.heartbeat || Date.now() - new Date(w.heartbeat) > 180000);
  const status = bad
    ? "Sync issue"
    : stale
      ? "Check worker"
      : w.boxes.length
        ? "Inbox sync active"
        : "No inbox connected";
  return (
    <div className="shell">
      {menu && <div className="cover" onClick={() => show(false)} />}
      <aside className={menu ? "open" : ""}>
        <Brand />
        <div className="workspace">
          <Avatar name={w.profile.name} />
          <div className="grow">
            <b>{w.profile.name}</b>
            <small>Company workspace</small>
          </div>
        </div>
        <nav>
          {groups.map(([label, ...items]) => (
            <div key={label}>
              <span className="sectionName">{label}</span>
              {items.map(([k, I, t]) => (
                <a
                  key={k}
                  href={"#" + k}
                  onClick={() => show(false)}
                  className={k === page ? "active" : ""}
                >
                  <I />
                  {t}
                  {k === "review" && count > 0 && <em>{count}</em>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sideFoot">
          <div className="row">
            <ShieldCheck /> Self-hosted
          </div>
          <button onClick={logout}>
            <LogOut /> Sign out
          </button>
        </div>
      </aside>
      <main>
        <header>
          <div className="row">
            <button
              className="icon mobile"
              aria-label="Open navigation"
              onClick={() => show(true)}
            >
              <Menu />
            </button>
            <h2>{title}</h2>
          </div>
          <div className="row tools">
            <button onClick={() => nav("mailboxes")} className="status">
              <i
                className={
                  "dot " + (bad || stale || !w.boxes.length ? "off" : "")
                }
              />
              {status}
            </button>
            <button
              className="icon"
              aria-label="Switch theme"
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button className="primary" onClick={demo}>
              <Plus /> Demo email
            </button>
            <button
              className="icon account"
              aria-label="Settings"
              onClick={() => nav("settings")}
            >
              <Avatar name={w.email} />
            </button>
          </div>
          {busy && <div className="loading" />}
        </header>
        <div className="content">
          {bad && (
            <div className="warn between banner">
              {bad.address} · {bad.error}
              <button onClick={() => nav("mailboxes")}>Check inbox</button>
            </div>
          )}
          <div className="enter" key={page}>
            {View ? <View {...props} /> : <MailPage {...props} />}
          </div>
        </div>
      </main>
      {modal && <Demo act={act} busy={busy} close={() => display(false)} />}
      {msg && (
        <div
          role="status"
          className={"toast " + (msg.ok ? "okay" : "")}
          onClick={() => pop(null)}
        >
          {msg.ok ? <CheckCircle2 /> : <TriangleAlert />}
          {msg.message}
          <X />
        </div>
      )}
    </div>
  );
}
function App() {
  const [session, save] = useState(),
    [error, fail] = useState(false);
  const check = () =>
    api("/session")
      .then((d) => {
        fail(false);
        save(d);
      })
      .catch(() => fail(true));
  useEffect(() => {
    check();
    const expired = () => save({ installed: true, logged: false });
    window.addEventListener("expired", expired);
    return () => window.removeEventListener("expired", expired);
  }, []);
  if (error)
    return (
      <div className="empty">
        <h2>API unavailable</h2>
        <p>Check the Node server and MongoDB, then retry.</p>
        <button onClick={check}>Retry</button>
      </div>
    );
  if (!session) return <div className="empty">Loading Mailora…</div>;
  if (!session.logged)
    return <Login installed={session.installed} onLogin={check} />;
  return (
    <Workspace
      logout={async () => {
        try {
          await api("/logout", {});
          location.hash = "";
          await check();
        } catch {
          alert("Sign out could not be confirmed. Try again.");
        }
      }}
    />
  );
}
createRoot(document.getElementById("root")).render(<App />);
