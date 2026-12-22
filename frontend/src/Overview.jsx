import React, { useState } from "react";
import {
  Inbox,
  ArrowUpRight,
  ArrowRight,
  ScanEye,
  Sparkles,
  Check,
  MailPlus,
  CircleDashed,
  Clock3,
  ChevronRight,
  Filter,
} from "lucide-react";
import { Flight, Avatar, badge, when, nav } from "./shared";
function Graph({ series }) {
  const [selected, select] = useState(6);
  const max = Math.max(4, ...series.flatMap((x) => [x.received, x.replies]));
  const step = Math.ceil(max / 4);
  const X = (i) => 36 + i * 86,
    Y = (y) => 146 - (y * 32) / step;
  const line = (key) =>
    series
      .map((x, i) =>
        i
          ? "C " +
            (X(i) - 40) +
            " " +
            Y(series[i - 1][key]) +
            " " +
            (X(i) - 46) +
            " " +
            Y(x[key]) +
            " " +
            X(i) +
            " " +
            Y(x[key])
          : "M 36 " + Y(x[key]),
      )
      .join(" ");
  const row = series[selected];
  return (
    <section className="card pad graph">
      <div className="between">
        <h2>Mail activity</h2>
        <small className="row">
          <Clock3 /> Last 7 days · UTC
        </small>
      </div>
      <div className="legend row">
        <span>
          <i />
          Received <b>{row.received}</b>
        </span>
        <span>
          <i />
          Replies <b>{row.replies}</b>
        </span>
        <small>{row.day.slice(5)}</small>
      </div>
      <svg
        viewBox="0 0 580 185"
        aria-label="Weekly activity by day"
        role="img"
        onMouseLeave={() => select(6)}
      >
        <defs>
          <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#9773ff" stopOpacity=".27" />
            <stop offset="1" stopColor="#9773ff" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path
              stroke="var(--edge)"
              strokeDasharray="3 4"
              d={"M 36 " + Y(i * step) + " h 516"}
            />
            <text x="0" y={Y(i * step) + 4}>
              {i * step}
            </text>
          </g>
        ))}
        <path d={line("received") + " L552 146 H36Z"} fill="url(#wash)" />
        {["received", "replies"].map((k, i) => (
          <g key={k} stroke={i ? "#23b5a2" : "#8861f2"}>
            <path
              className="chartline"
              d={line(k)}
              strokeWidth="3"
              fill="none"
            />
            <circle
              cx={X(selected)}
              cy={Y(row[k])}
              r="4.5"
              fill="var(--paper)"
              strokeWidth="3"
            />
          </g>
        ))}
        {series.map((x, i) => (
          <g key={x.day}>
            <text textAnchor="middle" x={X(i)} y="176">
              {new Date(x.day + "T12:00:00Z").toLocaleDateString("en", {
                weekday: "short",
                timeZone: "UTC",
              })}
            </text>
            <rect
              x={X(i) - 36}
              y="0"
              width="76"
              height="180"
              fill="transparent"
              onPointerEnter={() => select(i)}
              onClick={() => select(i)}
            />
          </g>
        ))}
      </svg>
    </section>
  );
}
export function Overview({ w, latest, demo }) {
  const s = w.stats,
    boxes = w.boxes,
    live = w.mode === "auto",
    draft = w.mode === "draft",
    ready = boxes.some((x) => x.enabled && !x.error);
  const steps = [
    [
      "Add company knowledge",
      !!(
        w.sources.length ||
        w.profile.description ||
        w.profile.services ||
        w.profile.hours ||
        w.profile.contact ||
        w.profile.address
      ),
      "knowledge",
    ],
    ["Connect a Gmail inbox", boxes.length > 0, "mailboxes"],
    ["Enable a mailbox", ready, "mailboxes"],
    ["Configure Gemini", w.gemini, "settings"],
    ["Choose a reply mode", w.mode !== "off", "automation"],
  ];
  const complete = steps.filter((x) => x[1]).length;
  return (
    <div className="stack overview">
      <section className="hero">
        <Flight />
        <div className="heroText">
          <span className="livepill">
            <i className={ready && (live || draft) ? "dot" : "dot off"} />
            {!live && !draft
              ? "Automation paused"
              : !ready
                ? "Check mailboxes"
                : live
                  ? "Auto reply on"
                  : "Drafts only"}
          </span>
          <h1>
            {complete === 5 ? "Your mail at a glance" : "Welcome to Mailora"}
          </h1>
          <p>
            {live
              ? "Routine questions can receive a reply using approved facts."
              : draft
                ? "Gemini drafts replies for you to check before sending."
                : "Set up your inbox and decide when Mailora can reply."}
          </p>
          <button
            onClick={() =>
              nav(complete === 5 ? "automation" : steps.find((x) => !x[1])[2])
            }
          >
            {complete === 5 ? "Manage automation" : steps.find((x) => !x[1])[0]}
            <ArrowRight />
          </button>
        </div>
      </section>
      <div className="metrics">
        {[
          [Inbox, "Emails received", s.all, "inbox"],
          [Sparkles, "AI replies sent", s.auto, "sent"],
          [
            ScanEye,
            "Needs review",
            (s.review || 0) + (s.failed || 0) + (s.unknown || 0),
            "review",
          ],
          [Filter, "Filtered", s.skipped, "skipped"],
        ].map(([Icon, label, n, page], i) => (
          <button className="card metric" key={label} onClick={() => nav(page)}>
            <span className={"tile c" + i}>
              <Icon />
            </span>
            <span>
              <small>{label}</small>
              <strong>{n || 0}</strong>
            </span>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      <div className="overviewSplit">
        <Graph series={w.series} />
        <section className="card pad checklist">
          <div className="between">
            <h2>{complete === 5 ? "System checks" : "Workspace setup"}</h2>
            <b>{complete}/5</b>
          </div>
          <div className="progress">
            <div style={{ width: complete * 20 + "%" }} />
          </div>
          {steps.map(([t, ok, k]) => (
            <button key={t} onClick={() => nav(k)}>
              {ok ? <Check className="yes" /> : <CircleDashed />}
              {t}
              <ChevronRight />
            </button>
          ))}
        </section>
      </div>
      <section className="card recent">
        <div className="between">
          <h2>Recent conversations</h2>
          <button className="link" onClick={() => nav("inbox")}>
            Open inbox <ArrowRight />
          </button>
        </div>
        {!latest.length ? (
          <div className="empty">
            <MailPlus />
            <h3>Try a sample inquiry</h3>
            <p>Test a draft without sending an email.</p>
            <button onClick={demo}>Create demo email</button>
          </div>
        ) : (
          latest.slice(0, 5).map((m) => (
            <button
              className="recentRow"
              key={m._id}
              onClick={() => nav("inbox", m._id)}
            >
              <Avatar name={m.name || m.from} />
              <strong>{m.name || m.from || "Unknown sender"}</strong>
              <span>{m.subject}</span>
              {badge(m)}
              <small>{when(m.received)}</small>
            </button>
          ))
        )}
      </section>
    </div>
  );
}
