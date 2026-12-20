// RR-485 · write the tasks of the 12 full fide-style mocks to SwissItem. CREATE ONLY, keyed by title.
//
//   npx tsx scripts/seed/rr485-apply.ts                                DRY RUN (default): reads only, prints counts
//   RR485_WRITE=yes npx tsx scripts/seed/rr485-apply.ts --confirm      WRITE: needs BOTH, after "merged"
//
// SwissItem has no unique key, so "keyed by title" is enforced here: a title that already has a row is never created again,
// and the run refuses if such a row has other content. Nothing is ever updated or deleted.
// The app serves the mocks from src/data/fide-mocks-2026.json; these rows keep the item table complete.
import { PrismaClient, type Prisma } from "@prisma/client";
import { fideSeedItems } from "../../src/lib/ch/fide-mocks";

const canon = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(canon).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().filter((k) => (v as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(",")}}`
  : JSON.stringify(v ?? null);

// the table has no column for the CEFR level: it travels in the payload
const rows = fideSeedItems().map(({ cefr, answer, payload, ...r }) => ({ ...r, payload: { ...(payload as object), cefr }, answer: answer ?? null, active: true }));
type Row = (typeof rows)[number];
const COLS = ["language", "track", "exam", "skill", "taskType", "difficulty", "prompt", "payload", "answer", "maxPoints", "active"] as const;
const grid = (xs: { language: unknown; exam: unknown; skill: unknown }[]) => JSON.stringify(xs.reduce<Record<string, number>>((a, x) => { const k = `${x.language}/${x.exam}/${x.skill}`; a[k] = (a[k] ?? 0) + 1; return a; }, {}));

async function main() {
  const confirm = process.argv.includes("--confirm"), flag = process.env.RR485_WRITE === "yes";
  if (confirm !== flag) { console.error("✗ a write needs BOTH --confirm and RR485_WRITE=yes; got only one. Nothing done."); process.exit(2); }
  if (new Set(rows.map((r) => r.title)).size !== rows.length) { console.error("✗ two mock rows have the same title. Nothing done."); process.exit(2); }
  const prisma = new PrismaClient();
  try {
    const select = { title: true, language: true, track: true, exam: true, skill: true, taskType: true, difficulty: true, prompt: true, payload: true, answer: true, maxPoints: true, active: true } as const;
    const before = (await prisma.swissItem.findMany({ select })) as Record<string, unknown>[];
    const byTitle = new Map<string, Record<string, unknown>[]>();
    for (const r of before) byTitle.set(String(r.title), [...(byTitle.get(String(r.title)) ?? []), r]);
    const same = (m: Row) => { const d = byTitle.get(m.title)!; return d.length === 1 && COLS.every((c) => canon(m[c]) === canon(d[0][c])); };
    const create = rows.filter((m) => !byTitle.has(m.title)), there = rows.filter((m) => byTitle.has(m.title)), differs = there.filter((m) => !same(m));
    console.log(`=== RR-485 full mocks apply — ${confirm ? "WRITE" : "DRY RUN (nothing is written)"} ===`);
    console.log(`bundle: ${rows.length} rows  ${grid(rows)}`);
    console.log(`database before: ${before.length} SwissItem rows  ${grid(before as { language: unknown; exam: unknown; skill: unknown }[])}`);
    console.log(`would create: ${create.length}`);
    console.log(`already present and identical: ${there.length - differs.length}`);
    console.log(`titles present with OTHER content or twice (never written): ${differs.length}`);
    if (differs.length) { console.error("✗ refusing: a title already exists with different content"); process.exitCode = 1; return; }
    if (!confirm) return;
    const res = await prisma.$transaction((tx) => tx.swissItem.createMany({ data: create.map((c) => ({ ...c, payload: c.payload as Prisma.InputJsonValue, answer: (c.answer ?? undefined) as Prisma.InputJsonValue | undefined })) as Prisma.SwissItemCreateManyInput[] }), { timeout: 300_000, maxWait: 60_000 });
    const after = (await prisma.swissItem.findMany({ select })) as Record<string, unknown>[];
    byTitle.clear();
    for (const r of after) byTitle.set(String(r.title), [...(byTitle.get(String(r.title)) ?? []), r]);
    const bad = rows.filter((m) => !byTitle.has(m.title) || !same(m)).length;
    console.log(`\n✓ written: created ${res.count}. database after: ${after.length} rows. Read back: ${rows.length - bad} of ${rows.length} identical.`);
    if (bad) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => { console.error(String(e?.message ?? e).replace(/postgres(ql)?:\/\/\S+/g, "<address hidden>")); process.exit(1); });
