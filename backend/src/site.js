import https from "node:https";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { Parser } from "htmlparser2";
import { fail } from "./lib.js";
export function publicIP(addr) {
  const ip = ipaddr.parse(addr);
  if (ip.range() !== "unicast") return false;
  return (
    ip.kind() === "ipv4" ||
    (ip.match(ipaddr.parse("2000::"), 3) &&
      !ip.match(ipaddr.parse("2001::"), 23) &&
      !ip.match(ipaddr.parse("2002::"), 16))
  );
}
export function validateURL(input) {
  let u;
  try {
    u = new URL(input);
  } catch {
    fail("Enter a public HTTPS page URL.");
  }
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !u.hostname.includes(".") ||
    isIP(u.hostname) ||
    u.hostname.includes(":") ||
    /(^|\.)(localhost|internal|local|home|invalid|test|onion)\.?$/i.test(
      u.hostname,
    )
  )
    fail("Use a public HTTPS hostname on port 443.");
  u.hash = "";
  return u;
}
export function readPage(html, url) {
  const output = [],
    links = new Set(),
    hidden = [];
  let title = "",
    inTitle = false;
  const block = /^(p|li|div|br|tr|section|h[1-6]|article|footer|main|ul|ol)$/;
  new Parser({
    onopentag(name, attrs) {
      hidden.push(
        hidden.at(-1) ||
          /^(nav|script|noscript|style|svg|iframe|form|button|header|template|aside|video)$/.test(
            name,
          ) ||
          attrs.hidden !== undefined ||
          attrs["aria-hidden"] === "true",
      );
      if (name === "title") inTitle = true;
      if (name === "a" && attrs.href && links.size < 12) {
        try {
          const x = new URL(attrs.href, url);
          x.hash = "";
          if (
            x.origin === url.origin &&
            x.href !== url.href &&
            !x.search &&
            !x.username &&
            !x.password &&
            x.href.length < 1700
          )
            links.add(x.href);
        } catch {}
      }
      if (!hidden.at(-1) && block.test(name)) output.push("\n");
    },
    onclosetag(name) {
      if (name === "title") inTitle = false;
      if (!hidden.pop() && block.test(name)) output.push("\n");
    },
    ontext(t) {
      if (inTitle) title += t;
      else if (!hidden.at(-1)) output.push(t);
    },
  }).end(html);
  const text = output
    .join("")
    .split("\n")
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .slice(0, 24000);
  if (!text) fail("No readable text. Paste the relevant information manually.");
  return {
    title: title.trim().slice(0, 120) || url.hostname,
    text,
    url: url.href,
    links: [...links],
  };
}
async function fetchPage(u) {
  const results = await lookup(u.hostname, { all: true, verbatim: false });
  if (!results.length || !results.every((x) => publicIP(x.address)))
    fail("Private or reserved network blocked.");
  const { address, family } = results[0];
  // Pin the vetted address while keeping hostname verification and SNI.
  return new Promise((resolve, reject) => {
    const req = https.get(
      u,
      {
        agent: false,
        family,
        lookup: (host, opts, cb) => cb(null, address, family),
        headers: {
          accept: "text/html",
          "accept-encoding": "identity",
          "user-agent": "MailoraOwnerImport/1.0",
        },
        signal: AbortSignal.timeout(9000),
      },
      (res) => {
        res.on("error", reject);
        if (
          [301, 302, 303, 307, 308].includes(res.statusCode) &&
          res.headers.location
        ) {
          try {
            resolve({ redirect: new URL(res.headers.location, u).href });
          } catch (e) {
            reject(e);
          }
          res.destroy();
          return;
        }
        if (
          res.statusCode !== 200 ||
          !/^text\/html\b/i.test(res.headers["content-type"] || "")
        ) {
          reject(Error());
          res.destroy();
          return;
        }
        const data = [];
        let size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 1500000) {
            reject(Error());
            res.destroy();
          } else data.push(chunk);
        });
        res.on("end", () =>
          resolve({ html: Buffer.concat(data).toString("utf8") }),
        );
      },
    );
    req.on("error", reject);
  });
}
export async function preview(input) {
  try {
    let u = validateURL(input);
    for (let n = 0; n < 4; n++) {
      const result = await fetchPage(u);
      if (result.html) return readPage(result.html, u);
      u = validateURL(result.redirect);
    }
  } catch (e) {
    if (e.public) throw e;
  }
  fail(
    "Could not read this page. Try its final public HTTPS URL or paste the text manually.",
  );
}
