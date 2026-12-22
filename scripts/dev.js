import { spawn } from "node:child_process";
const jobs = [
  ["--env-file=backend/.env", "--watch", "backend/src/server.js"],
  [
    "node_modules/vite/bin/vite.js",
    "frontend",
    "--host",
    "localhost",
    "--port",
    "5173",
    "--strictPort",
  ],
].map((args) => spawn(process.execPath, args, { stdio: "inherit" }));
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const job of jobs) if (!job.killed) job.kill();
  process.exitCode = code || 0;
}
jobs.forEach((j) => j.on("exit", stop));
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
