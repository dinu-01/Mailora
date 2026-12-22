// Executed by mongosh only on the first start of the Compose database.
const appDb = db.getSiblingDB("mailora");
appDb.createUser({
  user: "mailora",
  pwd: process.env.DB_PASSWORD,
  roles: [{ role: "readWrite", db: "mailora" }],
});
