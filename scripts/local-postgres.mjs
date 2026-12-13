// Starts a local PostgreSQL for development and tests (no Docker or admin rights needed).
// Data lives in .local-pg/ (git-ignored). Stop with Ctrl+C.
import EmbeddedPostgres from "embedded-postgres";

const pg = new EmbeddedPostgres({
  databaseDir: new URL("../.local-pg", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
  user: "livearte",
  password: "livearte",
  port: 54329,
  persistent: true,
});

const { existsSync } = await import("node:fs");
const dir = new URL("../.local-pg/PG_VERSION", import.meta.url);
if (!existsSync(dir)) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase("livearte");
} catch {
  // already exists
}
console.log("Local Postgres running: postgres://livearte:livearte@localhost:54329/livearte");

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
