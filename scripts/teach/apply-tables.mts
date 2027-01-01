// THE OWNER'S DATABASE STEP for the German teacher (/learn): creates four new, empty tables (TeachProfile, TeachLesson, TeachWord, TeachAiDay).
// Never run by the build. Nothing that exists is changed: before and after, the list of
// all other tables and the number of users must be the same, or the whole step is rolled back.
//   npx tsx scripts/teach/apply-tables.mts                                     dry run: reads only, says what is missing
//   $env:TEACH_CONFIRM='YES'; npx tsx scripts/teach/apply-tables.mts --apply    ONE transaction, then a read back
// The address comes from DATABASE_URL and is never printed. Exit 0 = the tables are there (or the dry run is clean), 1 = nothing was done.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { TX_LIMITS, prisma443 } from "./db-443";

/** NOT in prisma/migrations, on purpose: this product's build runs "prisma migrate deploy", also for a preview, and a preview uses the production database. */
export const SQL_FILE = "scripts/teach/teacher.sql";
export const TABLES: Record<string, number> = { TeachProfile: 7, TeachLesson: 7, TeachWord: 6, TeachAiDay: 4 }; // name → columns
type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

const columns = async (db: Db) => Object.fromEntries((await db.$queryRawUnsafe<{ t: string; n: number }[]>(`SELECT table_name::text AS t, count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'public' GROUP BY 1 ORDER BY 1`)).map((r) => [r.t, r.n]));
const others = (c: Record<string, number>) => JSON.stringify(Object.entries(c).filter(([t]) => !(t in TABLES)));
const users = async (db: Db) => (await db.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "User"`))[0].n;
const statements = (sql: string) => sql.replace(/^--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean);

export async function run(db: PrismaClient, o: { apply: boolean; confirmed: boolean; log?: (s: string) => void; sql?: string }): Promise<number> {
  const log = o.log ?? console.log, sql = o.sql ?? readFileSync(SQL_FILE, "utf8").replace(/\r\n/g, "\n");
  const now = await columns(db), there = Object.keys(TABLES).filter((t) => t in now), right = there.filter((t) => now[t] === TABLES[t]);
  if (!("User" in now)) { log("STOP: this database has no User table, so it is not the AlmiSwiss database. Nothing done."); return 1; }
  if (!("SwissItem" in now)) { log("STOP: this database has no SwissItem table, so it is another product's database. Nothing done."); return 1; }
  if (right.length === 4) { log("ALREADY DONE: the four teacher tables are there. Nothing to do."); return 0; }
  if (there.length) { log(`STOP: ${there.join(", ")} exist, but not as this step makes them. Nothing done.`); return 1; }
  log("The four teacher tables are missing. They would be created: TeachProfile, TeachLesson, TeachWord, TeachAiDay (new and empty).");
  if (!o.apply) { log("DRY RUN: nothing written."); return 0; }
  if (!o.confirmed) { log("STOP: no confirmation. Nothing written."); return 1; }
  try {
    await db.$transaction(async (tx) => {
      const before = others(await columns(tx)), n = await users(tx);
      for (const s of statements(sql)) await tx.$executeRawUnsafe(s);
      const after = await columns(tx);
      if (others(after) !== before) throw new Error("another table changed");
      if ((await users(tx)) < n) throw new Error("users were lost");
      for (const [t, c] of Object.entries(TABLES)) if (after[t] !== c) throw new Error(`${t} was not made as planned`);
    }, TX_LIMITS);
  } catch (e) { log(`ROLLED BACK, nothing written: ${e instanceof Error ? e.message.split("\n").at(-1) : "error"}`); return 1; }
  const back = await columns(db), ok = Object.entries(TABLES).every(([t, c]) => back[t] === c);
  log(ok ? "DONE and read back: the four tables are there." : "CHECK: the read back does not show the four tables.");
  return ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let code = 1;
  try { const db = prisma443(); try { code = await run(db, { apply: process.argv.includes("--apply"), confirmed: process.env.TEACH_CONFIRM === "YES" }); } finally { await db.$disconnect(); } }
  catch (e) { console.log(`STOP: ${e instanceof Error ? e.message.split("\n").at(-1)!.replace(/postgres(ql)?:\/\/\S+/g, "(address)") : "error"}`); }
  process.exit(code);
}
