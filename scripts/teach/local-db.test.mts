// THE TEACHER'S DATABASE SIDE, for real, against a throwaway LOCAL Postgres (never production; every address is 127.0.0.1).
//   1. the owner's step (apply-tables.mts): refuses another product's database, a dry run writes nothing, no confirmation → nothing written, a
//      failing statement rolls everything back, the write makes exactly what schema.prisma describes, a second run finds nothing to do
//   2. store.ts: answers sent at the same moment are both kept, a finished lesson enters the review, the daily AI cap holds under 40 requests
//   npx tsx scripts/teach/local-db.test.mts        (needs PostgreSQL binaries, PG_BIN; skipped where there are none)
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { prisma443 } from "./db-443";
import { startWsTcpProxy } from "./ws-tcp-proxy";
import { SQL_FILE, run } from "./apply-tables.mjs";

if (readdirSync(".").some((n) => /^\.env/.test(n))) { console.log("STOP: this folder has a .env file. Run the test in a clean copy."); process.exit(1); }
const BIN = process.env.PG_BIN ?? "C:\\Program Files\\PostgreSQL\\18\\bin", exe = (n: string) => join(BIN, process.platform === "win32" ? `${n}.exe` : n);
if (!existsSync(exe("initdb"))) { console.log(`SKIPPED: no PostgreSQL in ${BIN}`); process.exit(0); }
const PORT = 57000 + Math.floor(Math.random() * 800), DIR = mkdtempSync(join(tmpdir(), "teachpg-")), url = (d: string) => `postgresql://postgres@127.0.0.1:${PORT}/${d}?connection_limit=20`;
const sh = (cmd: string, args: string[], env: Record<string, string> = {}) => { const r = spawnSync(cmd, args, { windowsHide: true, encoding: "utf8", stdio: ["ignore", args[0] === "start" || args.includes("start") ? "ignore" : "pipe", "pipe"], env: { ...process.env, ...env } }); if (r.status !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout || "").slice(-600)}`); return r.stdout; };
const prisma = (d: string, ...a: string[]) => sh(process.execPath, [join("node_modules", "prisma", "build", "index.js"), ...a], { DATABASE_URL: url(d), DATABASE_URL_UNPOOLED: url(d) });
const { neonConfig } = createRequire(import.meta.url)("@neondatabase/serverless") as typeof import("@neondatabase/serverless"); // the copy that db-443.ts uses
let n = 0; const ok = (name: string) => { n++; console.log(`  PASS ${name}`); };

sh(exe("initdb"), ["-D", DIR, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-sync"]);
const started = spawnSync(exe("pg_ctl"), ["-D", DIR, "-o", `-p ${PORT} -h 127.0.0.1`, "-w", "-l", join(DIR, "log"), "start"], { windowsHide: true, stdio: "ignore" });
try {
  assert.equal(started.status, 0, "the local server did not start");
  const root = new PrismaClient({ datasourceUrl: url("postgres") });
  for (const d of ["ch", "other"]) await root.$executeRawUnsafe(`CREATE DATABASE ${d}`);
  const said: string[] = [], log = (s: string) => { said.push(s); };
  const other = new PrismaClient({ datasourceUrl: url("other") });
  await other.$executeRawUnsafe(`CREATE TABLE "User" (id text)`);
  assert.equal(await run(other, { apply: true, confirmed: true, log }), 1); assert.match(said.at(-1)!, /another product/); await other.$disconnect(); ok("another product's database is refused");

  // production as it is now: every migration (the new tables are not one of them)
  for (const m of readdirSync("prisma/migrations").filter((x) => /^\d/.test(x)).sort()) prisma("ch", "db", "execute", "--file", `prisma/migrations/${m}/migration.sql`, "--schema", "prisma/schema.prisma");
  const db = new PrismaClient({ datasourceUrl: url("ch") }), has = async () => (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name LIKE 'Teach%'`))[0].n;
  await db.$executeRawUnsafe(`CREATE TABLE "_prisma_migrations" ("id" VARCHAR(36) PRIMARY KEY, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ, "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ, "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`);
  for (const id of ["u1", "u2", "u3"]) await db.user.create({ data: { id, email: `${id}@example.test`, passwordHash: "x" } });
  assert.equal(await run(db, { apply: false, confirmed: true, log }), 0); assert.equal(await has(), 0); ok("the dry run writes nothing");
  assert.equal(await run(db, { apply: true, confirmed: false, log }), 1); assert.equal(await has(), 0); ok("without YES nothing is written");
  const sql = (await import("node:fs")).readFileSync(SQL_FILE, "utf8");
  assert.equal(await run(db, { apply: true, confirmed: true, log, sql: `${sql};\nCREATE TABLE "User" (id text)` }), 1); assert.equal(await has(), 0); ok("a failing statement rolls everything back");
  assert.equal(await run(db, { apply: true, confirmed: true, log, sql: `${sql};\nALTER TABLE "User" ADD COLUMN oops text` }), 1); assert.equal(await has(), 0); assert.match(said.at(-1)!, /another table changed/); ok("a change to an existing table rolls everything back");
  // the write itself goes through the owner's own client (Neon driver over a WebSocket, here to a local proxy)
  const proxy = await startWsTcpProxy(PORT), owner = prisma443("postgresql://postgres@ep-local.neon.tech/ch"); neonConfig.useSecureWebSocket = false; neonConfig.wsProxy = () => `127.0.0.1:${proxy.port}/v2`;
  assert.equal(await run(owner, { apply: true, confirmed: true, log }), 0); await owner.$disconnect(); proxy.server.close(); assert.equal(await has(), 4); assert.equal(await db.user.count(), 3); ok("the write makes the four tables, the users are untouched");
  assert.equal(await run(db, { apply: true, confirmed: true, log }), 0); assert.match(said.at(-1)!, /ALREADY DONE/); ok("a second run finds nothing to do");
  await db.$executeRawUnsafe(`DROP TABLE "_prisma_migrations"`);
  assert.match(prisma("ch", "migrate", "diff", "--from-url", url("ch"), "--to-schema-datamodel", "prisma/schema.prisma"), /No difference/i); ok("the database is exactly what schema.prisma describes");

  // the store, on the real tables
  process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED = url("ch"); delete process.env.VERCEL_ENV;
  const S = await import("../../src/lib/teach/store"), { LESSONS } = await import("../../src/lib/teach/product"), { DAILY_TURNS, DAILY_UNITS, underCap, utcDay } = await import("../../src/teach/engine/cap");
  const l = LESSONS.lessons.find((x) => x.order === 1)!; assert.ok(l, "no lessons in the bundle");
  assert.deepEqual((await S.profileOf("u1")).start, null); await S.saveProfile("u1", { uiLang: "ar", startLevel: "PLACED:2", placedBy: "TEST" }); const p = await S.profileOf("u1"); assert.equal(p.ui, "ar"); assert.equal(p.above, true); assert.equal((await S.profileOf("u2")).ui, "en"); ok("language and placement are saved, for one learner only");
  await Promise.all(l.exercises.map((e, i) => S.recordExercise("u1", l, e.id, i % 3 !== 0)));
  const st = (await S.lessonStates("u1"))[0]; assert.equal(st.total, l.exercises.length); assert.equal(st.done, true); assert.equal(st.right, l.exercises.filter((_, i) => i % 3).length); ok(`${l.exercises.length} answers sent at the same moment are all kept`);
  const w = await S.wordStates("u1"); assert.ok(l.words.every((x) => w.some((y) => y.id === x.id))); assert.equal((await S.wordStates("u2")).length, 0); ok("the words of the finished lesson enter the review");
  let calls = 0; const units = Math.ceil(DAILY_UNITS / 8), now = Date.now();
  await Promise.all(Array.from({ length: 40 }, () => underCap(S.capStore, "u3", now, units, async () => { calls++; return { value: "x", realUnits: null }; })));
  const used = await S.capStore.used("u3", utcDay(now)); assert.ok(calls >= 1 && calls <= 8 && used.units <= DAILY_UNITS && used.turns <= DAILY_TURNS, `${calls} calls, ${used.units} units`); ok(`40 requests at once: ${calls} calls, the day's cap holds`);
  await db.user.delete({ where: { id: "u1" } }); assert.equal((await S.wordStates("u1")).length + (await S.lessonStates("u1")).length, 0); ok("a deleted account takes its progress with it");
  await (await import("../../src/lib/prisma")).prisma.$disconnect(); await db.$disconnect(); await root.$disconnect();
  console.log(`TEACHER DATABASE TEST PASS (${n} checks, local Postgres only)`);
} finally {
  spawnSync(exe("pg_ctl"), ["-D", DIR, "-m", "immediate", "-w", "stop"], { windowsHide: true, stdio: "ignore" });
  rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
