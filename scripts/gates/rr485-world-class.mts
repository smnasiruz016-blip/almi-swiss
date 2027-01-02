// RR-485 gate. Reads what production serves: src/data/fide-mocks-2026.json through lib/ch/fide-mocks.ts, public/audio/ch/mocks,
// public/pictures/ch, lib/ch/fide-shared.ts, lib/ch/mock-clock.ts, lib/ch/cantons.ts and the page sources.
//
//   npx tsx scripts/gates/rr485-world-class.mts             GREEN on the real sources, or exit 1
//   npx tsx scripts/gates/rr485-world-class.mts --red=all   inject each fault in memory; exit 0 only if EVERY fault is
//                                                           caught by ITS OWN rule
//
//  W1  SHAPE     12 mocks (3 per language and route); 5 speaking tasks, 4×3 listening questions, the 6 official written tasks
//  W2  PACK      every word of the two packs is in the data unchanged (except a partner's voice)
//  W3  KEYS      picture questions: 3 different options, the key is one of them; every evidence stands in its transcript or
//                text; every written key is accepted by the marker and no other key of the task is; no key letter above 50%
//  W4  AUDIO     every clip the page, the review or the models point at is a real mp3 (over 4 KB)
//  W5  PICTURES  every picture exists, has no script, link or description in it, and the three options of a question differ
//  W6  NO LEAK   what the mock page sends holds no key, reason, evidence, transcript, examiner line, caption or model
//  W7  MARKS     all right = full points, blank = 0; the maximum per task is the handbook's
//  W8  LEVELS    oral = 2/3 speaking + 1/3 listening, written by module weight, the handbook's thresholds, no estimate
//                while an AI mark is missing
//  W9  GRADER    every AI-marked task is found by the existing grader, with criteria and a level
//  W10 CLOCK     the countdown standard: the deadline survives a reload, nothing is submitted silently after an absence
//  W11 CLAIMS    the retired claims are nowhere in src, and the approved sentences are on the pages that need them
//  W12 CANTONS   every canton fact has an official link, the date is shown, unread cantons are named, B2 never "fide is enough"
//  W13 WORDS     a word needs a letter or a digit; the AI floor counts real words; no old counter left
//  W14 SWISS     no ß anywhere in the German mocks; German voices are de-CH, French voices fr-CH
//  W15 LOGIN     the home page has no fixed "Log in" link
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { FIDE_MOCKS, fideGradeItemById, gradeFideMock, matchShort, moduleWeights, toClientMock, type FideMockRaw } from "../../src/lib/ch/fide-mocks";
import * as shared from "../../src/lib/ch/fide-shared";
import * as clock from "../../src/lib/ch/mock-clock";
import * as cantons from "../../src/lib/ch/cantons";
import { countWords, gradableLength } from "../../src/lib/ch/word-count";
import { examForItem } from "../../src/lib/ch/productive-prompt";

const ROOT = join(import.meta.dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const loose = (s: string) => s.toLowerCase().replace(/[‘’'“”".,;:!?…–—()«»\s-]+/g, " ").trim();
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const code = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/[^\n]*$/gm, "");

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(relative(ROOT, p).replace(/\\/g, "/"));
  }
  return out;
}

const WRITTEN = { "A1-A2": "T1,T2|T3,T4|T5,T6", "A2-B1": "T7,T8|T9,T10|T11,T12" } as const;
const WEIGHTS = { "A1-A2": [27, 33.5, 39.5], "A2-B1": [32, 25.5, 42.5] } as const;
const MAX: Record<string, number> = { T1: 8, T2: 5, T3: 5, T4: 11, T5: 5, T6: 14, T7: 5, T8: 14, T9: 6, T10: 9, T11: 8, T12: 17 };

const BANNED: [RegExp, string][] = [
  [/full (CEFR )?level (above|more|lower|apart)/i, "speaking a full level above writing"],
  [/rather than averag|never average|instead of averaging/i, "skills are never averaged"],
  [/levels are (asymmetrical|not symmetrical)|requirement is not symmetrical/i, "the asymmetry argument for separate bands"],
  [/fide (itself )?publishes no (such|score)/i, "fide publishes no thresholds"],
  [/result\s+is a level per skill/i, "fide gives a level per skill"],
];
const MUST: [string, RegExp, string][] = [
  ["src/app/page.tsx", /\{LEVELS_LINE\}/, "Fix 1 on the home page"],
  ["src/app/page.tsx", /\{TWO_LEVELS_LINE\}/, "Fix 2 on the home page"],
  ["src/app/page.tsx", /\{FIDE_ENDS_LINE\}/, "Fix 3 on the home page"],
  ["src/app/page.tsx", /\/swiss-language-levels-by-canton/, "the canton checker link on the home page"],
  ["src/app/swiss-naturalisation-language/page.tsx", /\{LEVELS_LINE\}[\s\S]*\{TWO_LEVELS_LINE\}/, "Fixes 1 and 2 on the naturalisation page"],
  ["src/app/swiss-naturalisation-language/facts.ts", /v: FIDE_ENDS_LINE/, "Fix 3 on the naturalisation page"],
  ["src/lib/seo/content.ts", /\$\{LEVELS_LINE\}[\s\S]*FIDE_ENDS_LINE[\s\S]*\$\{TWO_LEVELS_LINE\}/, "the three fixes on the exam pages"],
  ["src/app/swiss-language-levels-by-canton/page.tsx", /\{FIDE_ENDS_LINE\}[\s\S]*<CantonChecker \/>/, "Fix 3 and the checker on the canton page"],
  ["src/app/sitemap.ts", /\/swiss-language-levels-by-canton/, "the canton page in the sitemap"],
  ["src/components/ch/FideMockRunner.tsx", /\{ESTIMATE_LABEL\}/, "the estimate label on the result"],
  ["src/components/ch/FideMockRunner.tsx", /the recording stays on this device/, "where the recording goes"],
  ["src/app/api/ch/fide-mock/submit/route.ts", /if \(!hasPaidAccess\(user\)\)[\s\S]*gradeFideMock/, "the paid check before any marking"],
];

interface World {
  mocks: FideMockRaw[];
  packs: FideMockRaw[];
  size: (p: string) => number;
  svg: (p: string) => string;
  project: (m: FideMockRaw) => unknown;
  grade: typeof gradeFideMock;
  shared: Pick<typeof shared, "fideResult" | "THRESHOLDS" | "levelFor">;
  clock: typeof clock;
  cantons: { CANTONS: cantons.CantonFact[]; CHECKED_ON: string };
  files: Map<string, string>;
  countWords: typeof countWords;
  find: typeof fideGradeItemById;
}

const allRight = (m: FideMockRaw) => {
  const a: Record<string, string> = {};
  for (const b of m.oral.listening.blocks) for (const i of b.items) a[i.id] = i.key;
  for (const x of m.written.modules)
    for (const t of x.tasks) {
      t.items?.forEach((i) => (a[i.id] = i.key));
      t.form_fields?.forEach((_, k) => (a[`${t.id}|${k}`] = "x1"));
      t.texts?.forEach((c) => (a[c.id] = c.key));
      t.parts?.forEach((p) => (a[p.item.id] = p.item.false_summary));
    }
  return a;
};
/** The pack's words, without the fields the build adds or corrects (voices, ids of the mock). */
const bare = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(bare) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !/voice$|^gender$|^slug$|^language$|^pitch$|^model_voice/.test(k)).map(([k, x]) => [k, bare(x)])) : v;

function check(w: World): string[] {
  const f: string[] = [];
  const bad = (s: string) => f.push(s);
  /* W1 */
  if (w.mocks.length !== 12) bad(`W1 SHAPE ${w.mocks.length} mocks, want 12`);
  for (const l of ["DE", "FR"]) for (const r of ["A1-A2", "A2-B1"]) { const n = w.mocks.filter((m) => m.language === l && m.route === r).length; if (n !== 3) bad(`W1 SHAPE ${l} ${r}: ${n} mocks, want 3`); }
  for (const m of w.mocks) {
    if (m.oral.speaking.tasks.length !== 5) bad(`W1 SHAPE ${m.id}: ${m.oral.speaking.tasks.length} speaking tasks`);
    if (m.oral.listening.blocks.map((b) => b.items.length).join() !== "3,3,3,3") bad(`W1 SHAPE ${m.id}: listening ${m.oral.listening.blocks.map((b) => b.items.length)}`);
    const t = m.written.modules.map((x) => x.tasks.map((y) => y.task).join()).join("|");
    if (t !== WRITTEN[m.route]) bad(`W1 SHAPE ${m.id}: written ${t}`);
    if (m.written.modules.map((x) => x.weight_pct).join() !== WEIGHTS[m.route].join()) bad(`W1 SHAPE ${m.id}: the module weights are not the handbook's`);
  }
  /* W2 */
  for (const p of w.packs) {
    const m = w.mocks.find((x) => x.id === p.id);
    if (!m) { bad(`W2 PACK ${p.id} is missing`); continue; }
    if (JSON.stringify(bare(p.oral)) !== JSON.stringify(bare(m.oral)) || JSON.stringify(bare(p.written)) !== JSON.stringify(bare(m.written))) bad(`W2 PACK ${p.id}: the data differs from the pack`);
  }
  /* W3 */
  const letters: Record<string, Record<string, number>> = {};
  const count = (kind: string, k: string) => { (letters[kind] ??= {})[k] = (letters[kind][k] ?? 0) + 1; };
  const inText = (ev: string | string[], text: string) => [ev].flat().flatMap((e) => e.split(/…|\.\.\.| \/ /)).map(loose).filter(Boolean).every((e) => loose(text).includes(e));
  for (const m of w.mocks) {
    for (const b of m.oral.listening.blocks)
      for (const i of b.items) {
        if (!inText(i.evidence, i.transcript.map((x) => x.text).join(" "))) bad(`W3 KEYS ${i.id}: the evidence is not in the transcript`);
        if (!i.reason_en?.trim()) bad(`W3 KEYS ${i.id} has no reason`);
        if (!i.options) continue;
        if (i.options.length !== 3 || new Set(i.options.map((o) => loose(o.text))).size !== 3) bad(`W3 KEYS ${i.id}: not three different options`);
        if (!i.options.some((o) => o.label === i.key)) bad(`W3 KEYS ${i.id}: the key is not an option`);
        count("pictures", i.key);
      }
    for (const x of m.written.modules)
      for (const t of x.tasks) {
        const text = [t.announcement, t.text, t.incoming, ...(t.ads ?? [])].filter(Boolean).join(" ");
        for (const i of t.items ?? []) {
          if (!inText(i.evidence, text)) bad(`W3 KEYS ${i.id}: the evidence is not in the text`);
          for (const k of [i.key, ...(i.also_accept ?? [])]) if (matchShort(k, i.key, i.also_accept, i.prompt) !== 1) bad(`W3 KEYS ${i.id}: the marker refuses its own key "${k}"`);
          for (const o of t.items!) if (o.id !== i.id && matchShort(o.key, i.key, i.also_accept, i.prompt) === 1) bad(`W3 KEYS ${i.id}: the marker accepts another question's key "${o.key}"`);
          if (matchShort(text, i.key, i.also_accept, i.prompt) === 1) bad(`W3 KEYS ${i.id}: the whole text is accepted as the answer`);
        }
        for (const c of t.texts ?? []) { count("texts", c.key); if (!inText(c.evidence, c.text)) bad(`W3 KEYS ${c.id}: the evidence is not in the text`); if (!c.options.some((o) => o.label === c.key)) bad(`W3 KEYS ${c.id}: the key is not an option`); }
        for (const p of t.parts ?? []) { count("summaries", p.item.false_summary); if (!inText(p.item.evidence, p.text)) bad(`W3 KEYS ${p.item.id}: the evidence is not in the text`); if (!p.item.summaries.some((o) => o.label === p.item.false_summary)) bad(`W3 KEYS ${p.item.id}: the key is not an option`); }
      }
  }
  for (const [k, ls] of Object.entries(letters)) { const n = Object.values(ls).reduce((a, b) => a + b, 0); for (const [l, c] of Object.entries(ls)) if (c / n > 0.5) bad(`W3 KEYS ${k}: "${l}" is the key ${c} of ${n} times`); }
  for (const [a, k, p, want] of [["30 Franken", "30 Franken pro Jahr", "2 Preis für ein Jahr", 1], ["dreissig Franken", "30 Franken pro Jahr", "2 Preis für ein Jahr", 1], ["40 Franken", "30 Franken pro Jahr", "2 Preis für ein Jahr", 0], ["3 Wochen", "drei Wochen", "", 1], ["kein Ausweis", "einen Ausweis", "", 0], ["8 Uhr", "von 8 bis 10 Uhr", "", 0.5], ["", "30", "", 0]] as const)
    if (matchShort(a, k, [], p) !== want) bad(`W3 KEYS the marker gives "${a}" ${matchShort(a, k, [], p)} for "${k}", want ${want}`);
  /* W4–W7, W9 */
  for (const m of w.mocks) {
    const page = JSON.stringify(w.project(m));
    const blank = w.grade(m, {}), full = w.grade(m, allRight(m));
    const urls = new Set([...(page + JSON.stringify(blank.reveal)).matchAll(/"(\/(?:audio|pictures)\/[^"]+)"/g)].map((x) => x[1]));
    for (const u of urls) {
      if (u.endsWith(".mp3")) { if (w.size(`public${u}`) < 4096) bad(`W4 AUDIO ${u} is missing or empty`); continue; }
      if (w.size(`public${u}`) < 200) { bad(`W5 PICTURES ${u} is missing`); continue; }
      if (/<script|xlink|href=|<title|<desc|<!--|foreignObject/i.test(w.svg(`public${u}`))) bad(`W5 PICTURES ${u} holds a script, a link or a description`);
    }
    if ([...urls].filter((u) => /-E\d+\.mp3$/.test(u)).length !== m.oral.speaking.tasks.reduce((n, t) => n + (t.turns?.length ?? 0), 0)) bad(`W4 AUDIO ${m.id}: an examiner line has no clip on the page`);
    const secrets: string[] = [];
    for (const t of m.oral.speaking.tasks) secrets.push(...(t.turns ?? []).flatMap((u) => [u.examiner, u.model_answer]), t.model_answer ?? "", t.image_brief_en ?? "", ...(t.image_briefs_en ?? []));
    for (const b of m.oral.listening.blocks) for (const i of b.items) {
      secrets.push(i.reason_en, ...i.transcript.map((x) => x.text), ...(i.options ?? []).map((o) => o.text), ...(i.options ? [] : [i.key]));
      if (i.options && new Set(i.options.map((o) => w.svg(`public/pictures/ch/${i.id}-${o.label}.svg`))).size !== 3) bad(`W5 PICTURES ${i.id}: two options show the same picture`);
    }
    for (const x of m.written.modules) for (const t of x.tasks) secrets.push(...(t.items ?? []).map((i) => i.reason_en), ...(t.texts ?? []).map((c) => c.reason_en), ...(t.parts ?? []).map((p) => p.item.reason_en), ...(typeof t.model_answer === "string" ? [t.model_answer] : Object.values(t.model_answer ?? {}).filter((v) => v.length > 12)), ...(t.model_additions ?? []));
    for (const s of secrets) if (s && s.length > 6 && page.includes(JSON.stringify(s).slice(1, -1))) bad(`W6 NO LEAK ${m.id}: the page holds "${s.slice(0, 50)}"`);
    if (/"(key|reason_en|reason|evidence|transcript|false_summary|model_answer|also_accept|examiner|image_brief\w*)":/.test(page)) bad(`W6 NO LEAK ${m.id}: the page holds an answer field`);
    if (blank.marks.some((x) => x.points !== 0)) bad(`W7 MARKS ${m.id}: an empty paper gets points`);
    for (const x of full.marks) if (!x.ai && x.points !== x.max) bad(`W7 MARKS ${m.id} ${x.id}: all right gives ${x.points} of ${x.max}`);
    for (const x of m.written.modules) for (const t of x.tasks) { const n = blank.marks.filter((k) => k.id === t.id || k.id === `${t.id}|form`).reduce((a, k) => a + k.max, 0); if (n !== MAX[t.task]) bad(`W7 MARKS ${t.id}: ${n} points, the handbook gives ${MAX[t.task]}`); }
    if (blank.marks.filter((k) => k.unit === "listening").reduce((a, k) => a + k.max, 0) !== 12) bad(`W7 MARKS ${m.id}: listening is not out of 12`);
    for (const k of blank.marks.filter((x) => x.ai)) {
      const it = w.find(k.id), c = (it?.payload as { criteria?: string[] } | undefined)?.criteria ?? [];
      if (!it || !c.length || !/^(A1|A2|B1)$/.test(String(it.cefr)) || !examForItem(it)) bad(`W9 GRADER ${k.id} cannot be marked by the grader`);
    }
  }
  /* W8 */
  for (const m of w.mocks.slice(0, 4)) {
    const { marks } = w.grade(m, allRight(m)), W = moduleWeights(m), ids = marks.filter((x) => x.ai).map((x) => x.id);
    const all = (b: string) => Object.fromEntries(ids.map((i) => [i, b]));
    const top = w.shared.fideResult(m.route, W, marks, all("CLEAR"));
    if (top.oral?.pct !== 100 || top.written?.pct !== 100 || top.oral.level !== (m.route === "A1-A2" ? "A2" : "B1")) bad(`W8 LEVELS ${m.id}: a perfect paper is ${JSON.stringify(top)}`);
    const speak0 = w.shared.fideResult(m.route, W, marks, { ...all("CLEAR"), ...Object.fromEntries(m.oral.speaking.tasks.map((t) => [t.id, "BELOW"])) });
    if (speak0.oral?.pct !== 33.3) bad(`W8 LEVELS ${m.id}: full listening and no speaking gives ${speak0.oral?.pct}%, want a third`);
    if (w.shared.fideResult(m.route, W, marks, { ...all("CLEAR"), [m.oral.speaking.tasks[0].id]: undefined }).oral) bad(`W8 LEVELS ${m.id}: a level appears while an AI mark is missing`);
  }
  const L = w.shared.levelFor;
  for (const [r, s, p, want] of [["A1-A2", "oral", 25.9, "below A1"], ["A1-A2", "oral", 26, "A1"], ["A1-A2", "oral", 65, "A2"], ["A2-B1", "oral", 42.9, "below A2"], ["A2-B1", "oral", 43, "A2"], ["A2-B1", "oral", 78.9, "A2"], ["A2-B1", "oral", 79, "B1"], ["A1-A2", "oral", 64.9, "A1"], ["A1-A2", "written", 38.9, "below A1"], ["A1-A2", "written", 75.9, "A1"], ["A2-B1", "written", 38.9, "below A2"], ["A1-A2", "written", 39, "A1"], ["A1-A2", "written", 76, "A2"], ["A2-B1", "written", 39, "A2"], ["A2-B1", "written", 73, "B1"], ["A2-B1", "written", 72.9, "A2"]] as const)
    if (L(r, s, p) !== want) bad(`W8 LEVELS ${r} ${s} ${p}% is ${L(r, s, p)}, the handbook says ${want}`);
  /* W10 */
  const C = w.clock, t0 = 1_000_000, d = C.newDeadline(t0, 15), st = C.parseStored(JSON.stringify({ deadline: d, answers: { a: "1" } }));
  if (d !== t0 + 900_000 || st?.deadline !== d || st?.answers.a !== "1" || C.phaseOnLoad(st, t0 + 1) !== "running") bad("W10 CLOCK the deadline does not survive a reload");
  if (C.phaseOnLoad(st, d) !== "expired-away" || C.autoSubmitAtZero("expired-away", 0)) bad("W10 CLOCK a part that ran out during an absence is submitted silently");
  if (!C.hasUnfinished([st, null])) bad("W10 CLOCK an unfinished attempt is not asked about");
  const run = w.files.get("src/components/ch/FideMockRunner.tsx") ?? "";
  for (const x of ["RESUME_MOCK", "START_NEW_MOCK", "SUBMIT_WHAT_I_HAD", "START_AGAIN", "TIME_UP_COPY", "AWAY_COPY", "phaseOnLoad(", "hasUnfinished("]) if (!run.includes(x)) bad(`W10 CLOCK the runner does not use ${x}`);
  if (!/const MAX_PLAYS = 2;/.test(run) || shared.PART_MINUTES.speaking !== 15 || shared.PART_MINUTES.listening !== 15 || shared.PART_MINUTES.written !== 60) bad("W10 CLOCK two plays and 15 + 15 + 60 minutes are the official frame");
  /* W11, W13, W15 */
  for (const [p, s] of w.files) {
    const c = code(s).replace(/\s+/g, " ");
    for (const [re, why] of BANNED) if (re.test(c)) bad(`W11 CLAIMS ${p}: ${why}`);
    if (/\.split\(\/\\s\+\/\)\.filter\(Boolean\)\.length/.test(s)) bad(`W13 WORDS ${p} counts a dash as a word`);
  }
  for (const [p, re, why] of MUST) if (!re.test(w.files.get(p) ?? "")) bad(`W11 CLAIMS ${p}: missing ${why}`);
  if (w.countWords("Ich wohne — in Uster.") !== 4 || w.countWords("- … !") !== 0 || gradableLength("—  — — — — — — — — — — —") !== 0) bad("W13 WORDS a sign without a letter or a digit is counted");
  if (!/gradableLength\(response\) < MIN_GRADE_CHARS/.test(w.files.get("src/app/api/ch/grade/route.ts") ?? "")) bad("W13 WORDS the grader's floor counts signs");
  if (/Log in/.test(w.files.get("src/app/page.tsx") ?? "") || !/<HeroAccountLink \/>/.test(w.files.get("src/app/page.tsx") ?? "")) bad("W15 LOGIN the home page has a fixed Log in link");
  /* W12 */
  for (const c of w.cantons.CANTONS) {
    if (!c.sources.length || c.sources.some((s) => !/^https:\/\/([a-z.]+\.)?(ag|bs|konolfingen|bern|nw|sz|so|sem\.admin|vd|zg|zh|fide-info)\.ch\//.test(s.url))) bad(`W12 CANTONS ${c.name} has no official link`);
    if (c.oral === "B2" && c.fideEnough !== false) bad(`W12 CANTONS ${c.name} asks B2 but fide is not ruled out`);
    if (!c.oral && !/states no language level/.test(c.levelNote ?? "")) bad(`W12 CANTONS ${c.name} shows no level and does not say so`);
    if (c.code === "TG" && !/data of 2023/.test(c.levelNote ?? "")) bad("W12 CANTONS Thurgau does not say that its levels come from a study of 2023");
    if (/unconfirmed/i.test(JSON.stringify(c))) bad(`W12 CANTONS ${c.name} shows an unconfirmed note`);
  }
  if (w.cantons.CANTONS.filter((c) => c.oral === "B2").map((c) => c.name).sort().join() !== "Nidwalden,Schwyz,Solothurn,Thurgau,Zug") bad("W12 CANTONS the B2 cantons are not Nidwalden, Schwyz, Solothurn, Thurgau and Zug");
  if (w.cantons.CANTONS.length + cantons.UNREAD_CANTONS.length !== 26) bad("W12 CANTONS the list does not cover the 26 cantons");
  if (!/Checked on \{CHECKED_ON\}/.test(w.files.get("src/components/ch/CantonChecker.tsx") ?? "") || !/^\d+ \w+ 20\d\d$/.test(w.cantons.CHECKED_ON)) bad("W12 CANTONS the date of the check is not shown");
  /* W14 */
  for (const m of w.mocks) {
    const s = JSON.stringify(m);
    if (m.language === "DE" && s.includes("ß")) bad(`W14 SWISS ${m.id} has an ß`);
    for (const v of s.match(/[a-z]{2}-[A-Z]{2}-\w+Neural/g) ?? []) if (!v.startsWith(m.language === "DE" ? "de-CH" : "fr-CH")) bad(`W14 SWISS ${m.id} uses the voice ${v}`);
  }
  return [...new Set(f)];
}

const files = new Map(walk(join(ROOT, "src")).map((p) => [p, read(p)]));
const packs = ["DE", "FR"].flatMap((l) => (JSON.parse(read(`scripts/seed/raw/pack-2026/SWISS_pack_${l}.json`)) as { mocks: FideMockRaw[] }).mocks);
const real: World = {
  mocks: FIDE_MOCKS, packs, project: toClientMock, grade: gradeFideMock, shared, clock, cantons, files, countWords, find: fideGradeItemById,
  size: (p) => (existsSync(join(ROOT, p)) ? statSync(join(ROOT, p)).size : 0),
  svg: (p) => (existsSync(join(ROOT, p)) ? readFileSync(join(ROOT, p), "utf8") : ""),
};
const edit = (fn: (m: FideMockRaw[]) => void) => (w: World) => { const mocks = copy(w.mocks); fn(mocks); return { ...w, mocks }; };
const file = (p: string, fn: (s: string) => string) => (w: World) => { const s = w.files.get(p)!; const n = fn(s); if (n === s) throw new Error(`the fault did not change ${p}`); return { ...w, files: new Map(w.files).set(p, n) }; };

const FAULTS: [string, string, (w: World) => World][] = [
  ["a listening question is dropped", "W1", edit((m) => m[0].oral.listening.blocks[0].items.pop())],
  ["a module weight changes", "W1", edit((m) => { m[0].written.modules[0].weight_pct = 30; })],
  ["one word of a letter is rewritten", "W2", edit((m) => { m[2].written.modules[2].tasks[1].incoming += " Bitte."; })],
  ["a key points at no option", "W3", edit((m) => { m[0].oral.listening.blocks[0].items[0].key = "D"; })],
  ["an evidence line is not in the text", "W3", edit((m) => { m[6].written.modules[1].tasks[0].items![0].evidence = "jamais écrit"; })],
  ["every picture key becomes A", "W3", edit((m) => m.forEach((x) => x.oral.listening.blocks.forEach((b) => b.items.forEach((i) => { if (i.options) i.key = "A"; }))))],
  ["an audio clip is missing", "W4", (w) => ({ ...w, size: (p) => (p.endsWith("DE-M1-L01.mp3") ? 0 : w.size(p)) })],
  ["a picture is missing", "W5", (w) => ({ ...w, size: (p) => (p.endsWith("FR-M2-L03-B.svg") ? 0 : w.size(p)) })],
  ["two answers show the same picture", "W5", (w) => ({ ...w, svg: (p) => w.svg(p.replace("DE-M1-L02-B", "DE-M1-L02-A")) })],
  ["a picture holds its own description", "W5", (w) => ({ ...w, svg: (p) => w.svg(p) + (p.endsWith("DE-M1-S1-1.svg") ? "<title>x</title>" : "") })],
  ["the page sends the keys", "W6", (w) => ({ ...w, project: (m) => ({ ...(w.project(m) as object), raw: { key: m.oral.listening.blocks[0].items[0].key } }) })],
  ["the page sends the examiner's line", "W6", (w) => ({ ...w, project: (m) => ({ ...(w.project(m) as object), hint: m.oral.speaking.tasks.find((t) => t.turns)!.turns![0].examiner }) })],
  ["an empty paper gets a point", "W7", (w) => ({ ...w, grade: (m, a) => { const r = w.grade(m, a); r.marks.find((x) => !x.ai)!.points += 1; return r; } })],
  ["task 12 is worth 10 points", "W7", (w) => ({ ...w, grade: (m, a) => { const r = w.grade(m, a); r.marks.forEach((x) => { if (/T12$/.test(x.id)) x.max = 10; }); return r; } })],
  ["speaking and listening count the same", "W8", (w) => ({ ...w, shared: { ...w.shared, fideResult: (r, g, ms, b) => { const x = shared.fideResult(r, g, ms, b); return x.oral ? { ...x, oral: { ...x.oral, pct: 50 } } : x; } } })],
  ["the B1 oral line moves to 70", "W8", (w) => ({ ...w, shared: { ...w.shared, levelFor: (r, s, p) => (r === "A2-B1" && s === "oral" && p >= 70 ? "B1" : shared.levelFor(r, s, p - (p === 79 ? 10 : 0))) } })],
  ["a missing AI mark still gives a level", "W8", (w) => ({ ...w, shared: { ...w.shared, fideResult: (r, g, ms, b) => shared.fideResult(r, g, ms, Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v ?? "CLEAR"]))) } })],
  ["the grader does not know a task", "W9", (w) => ({ ...w, find: (id) => (id === "FR-M5-T10" ? undefined : fideGradeItemById(id)) })],
  ["a part is submitted during an absence", "W10", (w) => ({ ...w, clock: { ...w.clock, autoSubmitAtZero: () => true } })],
  ["the clips play without a limit", "W10", file("src/components/ch/FideMockRunner.tsx", (s) => s.replace("const MAX_PLAYS = 2;", "const MAX_PLAYS = 99;"))],
  ["the old claim comes back", "W11", file("src/app/pricing/page.tsx", (s) => `${s}\nexport const X = "speaking is asked a full level above writing";`)],
  ["fide ends at B1 leaves the home page", "W11", file("src/app/page.tsx", (s) => s.replaceAll("{FIDE_ENDS_LINE}", ""))],
  ["Solothurn says fide is enough", "W12", (w) => ({ ...w, cantons: { ...w.cantons, CANTONS: w.cantons.CANTONS.map((c) => (c.code === "SO" ? { ...c, fideEnough: true } : c)) } })],
  ["a canton fact cites a blog", "W12", (w) => ({ ...w, cantons: { ...w.cantons, CANTONS: w.cantons.CANTONS.map((c) => (c.code === "ZH" ? { ...c, sources: [{ label: "x", url: "https://blog.example.com/zh" }] } : c)) } })],
  ["a dash counts as a word", "W13", (w) => ({ ...w, countWords: (t) => t.split(/\s+/).filter(Boolean).length })],
  ["an ß in a German task", "W14", edit((m) => { m[1].title += " Straße"; })],
  ["a German voice from Germany", "W14", (w) => ({ ...w, mocks: JSON.parse(JSON.stringify(w.mocks).replace("de-CH-LeniNeural", "de-DE-KatjaNeural")) })],
  ["the fixed Log in link comes back", "W15", file("src/app/page.tsx", (s) => s.replace("<HeroAccountLink />", "<a href=\"/login\">Log in</a>"))],
];

const faults = check(real);
for (const x of faults.slice(0, 40)) console.log(`✗ ${x}`);
if (faults.length) { console.log(`RR-485 gate: FAIL (${faults.length})`); process.exit(1); }
if (process.argv.includes("--red=all")) {
  let missed = 0;
  for (const [name, rule, inject] of FAULTS) {
    const hits = check(inject(real)).filter((x) => x.startsWith(`${rule} `));
    if (!hits.length) missed++;
    console.log(`${hits.length ? "RED  " : "MISSED"} ${rule} ${name}${hits.length ? ` → ${hits[0]}` : ""}`);
  }
  console.log(missed ? `RR-485 red proof: ${missed} fault(s) NOT caught` : `RR-485 red proof: all ${FAULTS.length} faults caught by their own rule`);
  process.exit(missed ? 1 : 0);
}
console.log(`RR-485 gate: GREEN · 12 mocks · ${FIDE_MOCKS.reduce((n, m) => n + m.oral.listening.blocks.reduce((a, b) => a + b.items.length, 0), 0)} listening questions · ${cantons.CANTONS.length} cantons`);
