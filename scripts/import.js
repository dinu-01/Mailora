// Run on the company's own server, against its old and new databases.
// Never import old access tokens, password hashes or automation settings.
import { ObjectId } from "mongodb";
import { config, database, token } from "../backend/src/lib.js";

export async function importMvp(c, old, id, confirmed = false) {
  const o = await c.get();
  if (!o || o.mode !== "off")
    throw Error("Set up the new owner and pause automation first.");
  if (!/^[a-f0-9]{24}$/i.test(id))
    throw Error("Supply the original 24-character company ID.");
  const companyId = new ObjectId(id);
  const company = await old
    .collection("companies")
    .findOne({ _id: companyId, deletedAt: null });
  if (!company)
    throw Error("Company not found. Check the company ID and source database.");
  const user = await old
    .collection("users")
    .findOne(
      { _id: company.createdBy, deletedAt: null },
      { projection: { email: 1 } },
    );
  if (user?.email?.toLowerCase() !== o.email)
    throw Error("Use the same owner email as the old installation.");
  const mailboxes = await old
    .collection("mailboxes")
    .find({ companyId }, { projection: { email: 1 } })
    .toArray();
  const box =
    mailboxes.length === 1 ? mailboxes[0].email.toLowerCase() : "MVP history";
  const entries = await old
    .collection("knowledges")
    .find({ companyId })
    .limit(61)
    .toArray();
  if (entries.length > 60 || entries.some((x) => x.content?.length > 24000))
    throw Error("Split large sources or reduce to 60 entries before import.");
  if (o.sources.length && !o.imported)
    throw Error(
      "Use an empty new knowledge base to prevent overwriting changes.",
    );
  if (o.imported && o.imported !== id)
    throw Error(
      "This installation has already been linked to a different company.",
    );
  const emails = old.collection("emails");
  const total = await emails.countDocuments({ companyId });
  if (!confirmed)
    return { preview: true, knowledge: entries.length, messages: total };
  let added = 0;
  for await (const m of emails.find({ companyId })) {
    const gid = m.gmailId || "legacy-" + m._id,
      mailbox = m.source === "demo" ? "Sandbox" : box;
    const sent = m.status === "sent";
    const doc = {
      _id: token(),
      box: mailbox,
      source: "legacy",
      gid,
      received: m.createdAt || new Date(),
      thread: m.threadId || gid,
      from: m.from || "",
      body: m.body || "",
      subject: m.subject || "",
      draft: m.draft || "",
      status: sent ? "sent" : "archived",
      rev: 0,
      reason: "Read-only MVP import",
      ...(sent
        ? { sentBody: m.draft || "", sentAt: m.sentAt || m.updatedAt }
        : {}),
    };
    const result = await c.mail.updateOne(
      { box: mailbox, gid },
      { $setOnInsert: doc },
      { upsert: true },
    );
    added += result.upsertedCount;
  }
  if (!o.imported) {
    const profile = {
      ...o.profile,
      name: company.name,
      website: company.website || "",
      description: company.description || "",
      address: company.address || "",
      contact: [company.email, company.phone].filter(Boolean).join("\n"),
    };
    const sources = entries.map((k) => ({
      id: token(),
      title: k.title,
      text: k.content,
      url: "",
      updated: new Date(),
    }));
    const r = await c.owner.updateOne(
      { _id: "company", version: o.version, mode: "off" },
      { $set: { profile, sources, imported: id }, $inc: { version: 1 } },
    );
    if (!r.modifiedCount)
      throw Error("Settings changed. Check the installation and retry.");
  }
  await c.audit("MVP history imported", added + " messages");
  return { added, knowledge: entries.length };
}
if (process.argv[1]?.endsWith("import.js")) {
  const c = await database(config().mongo);
  try {
    const id = process.argv[2];
    console.log(
      await importMvp(
        c,
        c.client.db(process.env.MVP_DATABASE || "ai-email-saas"),
        id,
        process.argv.includes("--confirm"),
      ),
    );
  } finally {
    await c.client.close();
  }
}
