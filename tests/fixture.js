export function fixture(
  id,
  extra = "",
  body = "What are your opening hours?",
  sender = "guest@example.org",
) {
  return {
    id,
    threadId: "t" + id,
    labelIds: ["INBOX"],
    internalDate: Date.now(),
    raw: Buffer.from(
      [
        "From: Guest <" + sender + ">",
        "To: desk@example.org",
        "Subject: Opening hours",
        "Message-ID: <m" + id + "@example.org>",
        "Authentication-Results: mx.google.com; dmarc=pass header.from=example.org",
        extra,
        "",
        body,
      ]
        .filter((x, i) => x || i === 6)
        .join("\r\n"),
    ).toString("base64url"),
  };
}
