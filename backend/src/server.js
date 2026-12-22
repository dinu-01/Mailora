import { config, database } from "./lib.js";
import { appFor } from "./app.js";
import { engine } from "./worker.js";
const cfg = config();
let c;
try {
  c = await database(cfg.mongo);
} catch {
  console.error("MongoDB unavailable. Start MongoDB and check MONGODB_URI.");
  process.exit(1);
}
const worker = engine(c, cfg);
const server = appFor(c, cfg, worker).listen(
  cfg.port,
  cfg.production ? "0.0.0.0" : "127.0.0.1",
  () => {
    console.log("Mailora API on " + cfg.port + " • open " + cfg.origin);
    worker.start();
  },
);
let closing = false;
async function stop() {
  if (closing) return;
  closing = true;
  await Promise.all([worker.stop(), new Promise((r) => server.close(r))]);
  await c.client.close();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
