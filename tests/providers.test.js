import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { generate } from "../backend/src/ai.js";
import { defaults, open, hash } from "../backend/src/lib.js";
import { startGoogle, finishGoogle } from "../backend/src/gmail.js";
test("Gemini request format and model selection use only the configured API", async (t) => {
  const o = defaults();
  o.profile.name = "Sample";
  o.profile.hours = "We open at 9 am.";
  const cfg = { gemini: "fake", model: "gemini-3.1-flash-lite" };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(
      url,
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
    );
    assert.equal(options.headers["x-goog-api-key"], "fake");
    const data = JSON.parse(options.body);
    assert.equal(data.generationConfig.responseMimeType, "application/json");
    assert.doesNotMatch(options.body, /private@example.org/);
    const result = {
      category: "hours",
      language: "en",
      fullyAnswered: true,
      factIds: [1],
      draft: "Unverified answer.",
    };
    return Response.json({
      candidates: [
        {
          finishReason: "STOP",
          content: { parts: [{ text: JSON.stringify(result) }] },
        },
      ],
    });
  });
  const r = await generate(cfg, o, {
    subject: "Hours",
    body: "When are you open?",
    from: "private@example.org",
  });
  assert.equal(r.automatic, true);
  assert.match(r.draft, /9 am/);
});
test("bind OAuth state to session, verify PKCE, encrypt and reject replay", async (t) => {
  const cfg = {
    callback: "http://localhost:5173/api/gmail/callback",
    clientId: "test",
    clientSecret: "fake",
    key: randomBytes(32),
  };
  let saved, box;
  const c = {
    oauth: {
      insertOne: async (x) => {
        saved = x;
      },
      findOneAndDelete: async (q) => {
        if (!saved || saved.sid !== q.sid || saved._id !== q._id) return null;
        const out = saved;
        saved = null;
        return out;
      },
    },
    boxes: {
      findOne: async () => null,
      updateOne: async (q, u) => {
        box = u.$set;
      },
    },
    audit: async () => {},
  };
  const url = new URL(await startGoogle(c, cfg, "session"));
  const params = url.searchParams;
  const query = { state: params.get("state"), code: "dummy" };
  await assert.rejects(finishGoogle(c, cfg, "other", query));
  t.mock.method(globalThis, "fetch", async (target, options) => {
    if (target.includes("oauth2.googleapis.com")) {
      assert.equal(
        hash(options.body.get("code_verifier")),
        params.get("code_challenge"),
      );
      return Response.json({
        access_token: "unused",
        refresh_token: "private",
        scope: params.get("scope"),
      });
    }
    return Response.json({ emailAddress: "test@example.org" });
  });
  await finishGoogle(c, cfg, "session", query);
  assert.equal(open(cfg.key, box.secret, "test@example.org"), "private");
  assert.equal(box.enabled, false);
  await assert.rejects(finishGoogle(c, cfg, "session", query));
});

import dns from "node:dns/promises";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { Readable } from "node:stream";
import { EventEmitter } from "node:events";
import { preview } from "../backend/src/site.js";
test("website importer pins public DNS, follows verified redirects and rejects private hops", async (t) => {
  const original = dns.lookup;
  const requests = [];
  dns.lookup = async (name) => [
    {
      family: 4,
      address: name === "private.example.org" ? "10.20.0.1" : "8.8.8.8",
    },
  ];
  syncBuiltinESMExports();
  try {
    t.mock.method(https, "get", (url, opts, receive) => {
      const req = new EventEmitter();
      requests.push(url.href);
      opts.lookup(url.hostname, {}, (err, ip) => assert.equal(ip, "8.8.8.8"));
      const response = Readable.from([
        Buffer.from("<title>Garage</title><p>We open at 9 am.</p>"),
      ]);
      response.statusCode = url.pathname === "/work" ? 200 : 302;
      response.headers = {
        "content-type": "text/html",
        location:
          url.pathname === "/bad" ? "https://private.example.org" : "/work",
      };
      queueMicrotask(() => receive(response));
      return req;
    });
    const page = await preview("https://example.org");
    assert.equal(page.title, "Garage");
    assert.match(page.text, /9 am/);
    await assert.rejects(preview("https://example.org/bad"), /reserved/);
    assert.equal(requests.length, 3);
  } finally {
    dns.lookup = original;
    syncBuiltinESMExports();
  }
});
