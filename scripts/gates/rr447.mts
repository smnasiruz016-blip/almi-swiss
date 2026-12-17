// RR-447 / RR-447b gate · AlmiSwiss listening audio, model answers, the timed mock.
//
//   npx tsx scripts/gates/rr447.mts             GREEN on the real sources, or exit 1
//   npx tsx scripts/gates/rr447.mts --red=all   inject each fault into a copy of the facts; exit 0 only if EVERY fault
//                                               turns the gate RED by the rule it targets
//
// A1 AUDIO     all 340 listening items point at /audio/ch/<stem>.mp3; every file exists in public/, is an MP3 and is not
//              gitignored (so it ships in the deploy). No browser speech (speechSynthesis) anywhere in src.
// C1 PACK      the 18 fide mock-A tasks are each present ONCE, verbatim (task text = stimulus, model answer), with the
//              owner's RR-449 title and marking points (payload.criteria AND modelAnswer.markingPoints). A title that
//              another task in the bundle already has is held: the task keeps its code (two equal titles = one item id).
// C2 MODELS    every active writing/speaking task in every bundle has a model answer, verbatim from the owner's packs
// C3 STIMULUS  every active writing/speaking task has a non-empty stimulus (19 fide-german-speaking tasks had none)
// C4 UNIQUE    no title twice in a bundle
// M1 SITTING   every mock × level pair: parts in fide order, the stated counts, levelled tasks inside the chosen pair,
//              productive tasks only with a model answer
// M2 NO LEAK   nothing the mock page or the practice page sends carries an answer key, a transcript (mock) or a model
//              answer; the old payload pass-through is gone
// M3 TIMER     a countdown per part (setInterval + role="timer"); at 0 the part closes and the last one submits
// M4 LEVEL     the result is an estimated level per part (A1/A2/B1 or "below"), never pass/fail, never official
// M5 AI        writing/speaking go to the existing /api/ch/grade with { itemId, response }; no self-rating in the mock
// M6 AFTER     model answers come back only in the reply to a submitted answer (practice) or to Finish (mock)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { BUNDLE_FILES, itemsForSurface, stableItemId, type SwissItemSeed } from "../../src/lib/ch/items";
import { ALL_EXAMS } from "../../src/lib/ch/registry";
import { MOCK_FORMS, mockSitting, toMockClientItem } from "../../src/lib/ch/mocks";
import { clientPayload } from "../../src/lib/ch/client-item";
import { LEVEL_PAIRS, estimateLevel, type PairSlug } from "../../src/lib/ch/mock-shared";
import { isObjectiveTask } from "../../src/lib/ch/types";

const ROOT = process.cwd();
const rd = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const walk = (d: string): string[] =>
  fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(tsx?|mts)$/.test(e.name) ? [`${d}/${e.name}`] : []));

interface Raw { bundle: string; item: SwissItemSeed }
interface Sit { slug: string; pair: PairSlug; parts: { skill: string; count: number; items: SwissItemSeed[]; client: unknown[] }[] }
interface World {
  raw: Raw[];
  audio: Map<string, { exists: boolean; mp3: boolean; ignored: boolean }>;
  files: Map<string, string>;
  packTasks: { bundle: string; code: string; title: string; held: boolean; task: string; model: string; points: string[] }[];
  packModels: { bundle: string; title: string; text: string; stimulusToAdd?: string }[];
  sittings: Sit[];
  practiceClient: unknown[];
  estimate: typeof estimateLevel;
}

function load(): World {
  const raw: Raw[] = [];
  for (const b of BUNDLE_FILES) {
    const f = path.join(ROOT, "src/data/items", b);
    if (!fs.existsSync(f)) continue;
    for (const item of JSON.parse(fs.readFileSync(f, "utf8")) as SwissItemSeed[]) raw.push({ bundle: b.replace(/\.json$/, ""), item });
  }
  const audio = new Map<string, { exists: boolean; mp3: boolean; ignored: boolean }>();
  const urls = raw.map((r) => (r.item.payload as { audioUrl?: string }).audioUrl).filter((u): u is string => typeof u === "string");
  // git check-ignore exits 1 when NO path is ignored (the healthy case): read its stdout either way
  const checkIgnore = (input: string): string => {
    try {
      return execFileSync("git", ["check-ignore", "--no-index", "--stdin"], { input, cwd: ROOT, encoding: "utf8", windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    } catch (e) {
      const err = e as { status?: number; stdout?: string };
      if (err.status === 1) return err.stdout ?? "";
      throw e;
    }
  };
  const ignored = new Set(
    checkIgnore(urls.map((u) => `public${u}`).join("\n")).split(/\r?\n/).filter(Boolean),
  );
  for (const u of urls) {
    const f = path.join(ROOT, "public", u);
    const exists = fs.existsSync(f);
    const head = exists ? fs.readFileSync(f).subarray(0, 3) : Buffer.alloc(0);
    audio.set(u, { exists, mp3: exists && (head.toString("latin1") === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)), ignored: ignored.has(`public${u}`) });
  }
  const files = new Map<string, string>();
  for (const f of [...walk("src"), ".gitignore"]) files.set(f, rd(f));
  const RAW = "scripts/items/raw/rr447/";
  const pack = JSON.parse(rd(RAW + "almiswiss_fide_models_content.json")) as { items: Record<string, { title: string; exam: string; skill: string; payload: { task: string; modelAnswer: { text: string; markingPoints: string[] } } }[]> };
  const overrides = new Map((JSON.parse(rd(RAW + "almiswiss_mockA_titles_rr449.json")).items as { code: string; title: string }[]).map((x) => [x.code, x.title]));
  const fixes = new Map((JSON.parse(rd(RAW + "almiswiss_mockA_titles_fix.json")).items as { code: string; title: string; markingPoints: string[] }[]).map((x) => [x.code, x]));
  const packTasks = Object.values(pack.items).flat().map((t) => {
    const bundle = `fide-${t.exam === "FIDE_GERMAN" ? "german" : "french"}-${t.skill.toLowerCase()}`;
    const fx = fixes.get(t.title);
    if (!fx) throw new Error(`${t.title}: not in almiswiss_mockA_titles_fix.json`);
    // held: the owner's title already belongs to a task that is not a pack task (no mockForm)
    const held = raw.some((r) => r.bundle === bundle && r.item.title === fx.title && (r.item.payload as { mockForm?: string }).mockForm === undefined);
    // RR-449 B: a held task takes the owner's own title from almiswiss_mockA_titles_rr449.json
    return { bundle, code: t.title, title: held ? overrides.get(t.title) ?? t.title : fx.title, held, task: t.payload.task, model: t.payload.modelAnswer.text, points: fx.markingPoints };
  });
  if (fixes.size !== packTasks.length) throw new Error("the title fix does not name exactly the pack's tasks");
  const packModels = ["almiswiss_models_fide_german_writing.json", "almiswiss_models_fide_german_speaking.json", "almiswiss_models_fide_french_writing.json", "almiswiss_models_fide_french_speaking.json", "almiswiss_models_other_bundles.json"]
    .flatMap((f) => (JSON.parse(rd(RAW + f)).items as { bundle: string; title: string; modelAnswer: string; stimulusToAdd?: string }[]).map((r) => ({ bundle: r.bundle, title: r.title, text: r.modelAnswer, stimulusToAdd: r.stimulusToAdd })));
  const sittings: Sit[] = [];
  for (const f of MOCK_FORMS) {
    if (!f.parts.some((p) => itemsForSurface(f.exam, p.skill).length)) continue; // no content in this language yet (Italian)
    for (const pair of f.pairs)
      for (const seed of [1, 99, 123456789]) {
        sittings.push({
          slug: f.exam.slug, pair,
          parts: mockSitting(f, pair, seed).map((s) => ({ skill: s.part.skill, count: s.part.count, items: s.items, client: s.items.map(toMockClientItem) })),
        });
      }
  }
  const practiceClient = raw.filter((r) => r.item.active !== false).map((r) => clientPayload(r.item, "practice"));
  return { raw, audio, files, packTasks, packModels, sittings, practiceClient, estimate: estimateLevel };
}

type Fail = { rule: string; msg: string };
function check(w: World): Fail[] {
  const fails: Fail[] = [];
  const fail = (rule: string, msg: string) => fails.push({ rule, msg });
  const active = w.raw.filter((r) => r.item.active !== false);
  const src = (p: string) => w.files.get(p) ?? "";

  // ── A1 audio ──
  const listening = w.raw.filter((r) => r.item.skill === "LISTENING");
  if (listening.length !== 340) fail("A1", `${listening.length} listening items, expected 340`);
  for (const r of listening) {
    const u = (r.item.payload as { audioUrl?: string }).audioUrl;
    if (!u || !/^\/audio\/ch\/[a-z0-9-]+\.mp3$/.test(u)) { fail("A1", `${r.item.title}: audioUrl ${u} is not /audio/ch/<stem>.mp3`); continue; }
    const a = w.audio.get(u);
    if (!a?.exists) fail("A1", `${r.item.title}: ${u} has no file in public/`);
    else if (!a.mp3) fail("A1", `${r.item.title}: ${u} is not an MP3`);
    else if (a.ignored) fail("A1", `${u} is gitignored: it would not ship in the deploy`);
  }
  for (const [p, t] of w.files) if (p.startsWith("src/") && /speechSynthesis|SpeechSynthesisUtterance/.test(t)) fail("A1", `${p} uses the browser speech API`);

  // ── C1 pack tasks ──
  for (const t of w.packTasks) {
    const hits = w.raw.filter((r) => r.bundle === t.bundle && r.item.title === t.title);
    if (hits.length !== 1) { fail("C1", `${t.title}: ${hits.length} copies in ${t.bundle}`); continue; }
    const p = hits[0].item.payload as { stimulus?: string; criteria?: string[]; modelAnswer?: { text?: string; markingPoints?: string[] } };
    if (p.stimulus !== t.task) fail("C1", `${t.title}: the task text is not the pack's`);
    if (JSON.stringify(p.criteria) !== JSON.stringify(t.points)) fail("C1", `${t.title}: the criteria are not the owner's marking points`);
    if (p.modelAnswer?.text !== t.model || JSON.stringify(p.modelAnswer?.markingPoints) !== JSON.stringify(t.points)) fail("C1", `${t.title}: the model answer is not the pack's`);
  }
  // ── C2 models · C3 stimulus · C4 unique ──
  const modelOf = new Map(w.packModels.map((m) => [`${m.bundle}|${m.title}`, m]));
  for (const t of w.packTasks) modelOf.set(`${t.bundle}|${t.title}`, { bundle: t.bundle, title: t.title, text: t.model });
  for (const r of active) {
    if (isObjectiveTask(r.item.taskType)) continue;
    const p = r.item.payload as { stimulus?: string; modelAnswer?: { text?: string } };
    const want = modelOf.get(`${r.bundle}|${r.item.title}`);
    if (!p.modelAnswer?.text?.trim()) fail("C2", `${r.bundle} · ${r.item.title}: no model answer`);
    else if (!want || want.text !== p.modelAnswer.text) fail("C2", `${r.bundle} · ${r.item.title}: the model answer is not the owner's text`);
    if (!(typeof p.stimulus === "string" && p.stimulus.trim())) fail("C3", `${r.bundle} · ${r.item.title}: no stimulus`);
    else if (want?.stimulusToAdd !== undefined && p.stimulus !== want.stimulusToAdd) fail("C3", `${r.item.title}: the stimulus is not the owner's stimulusToAdd`);
  }
  const seen = new Set<string>();
  for (const r of w.raw) {
    const k = `${r.bundle}|${r.item.title}`;
    if (seen.has(k)) fail("C4", `${r.bundle}: "${r.item.title}" twice`);
    seen.add(k);
  }

  // ── M1 sittings ──
  const ORDER = ["LISTENING", "SPEAKING", "READING", "WRITING"];
  if (w.sittings.length < 6 * 3) fail("M1", `only ${w.sittings.length} sittings drawn`);
  for (const s of w.sittings) {
    if (s.parts.map((p) => p.skill).join() !== ORDER.join()) fail("M1", `${s.slug}: parts in order ${s.parts.map((p) => p.skill).join(",")}`);
    const { lo, hi } = LEVEL_PAIRS[s.pair];
    for (const p of s.parts) {
      if (p.items.length !== p.count) fail("M1", `${s.slug} ${s.pair} ${p.skill}: ${p.items.length} tasks, expected ${p.count}`);
      for (const it of p.items) {
        if (it.skill !== p.skill) fail("M1", `${s.slug} ${p.skill}: a ${it.skill} task`);
        if (it.cefr && it.cefr !== lo && it.cefr !== hi) fail("M1", `${s.slug} ${s.pair} ${p.skill}: "${it.title}" is ${it.cefr}, outside ${lo}–${hi}`);
        if (!isObjectiveTask(it.taskType) && !(it.payload as { modelAnswer?: unknown }).modelAnswer) fail("M1", `${s.slug}: "${it.title}" has no model answer`);
      }
    }
  }
  // ── M2 no leak ──
  const leak = (o: unknown, keys: string[]): string | null => {
    const t = JSON.stringify(o) ?? "";
    for (const k of keys) if (t.includes(`"${k}":`)) return k;
    return null;
  };
  for (const s of w.sittings)
    for (const p of s.parts)
      for (const c of p.client) {
        const k = leak(c, ["answer", "correctIndex", "pairs", "order", "correct", "transcript", "modelAnswer"]);
        if (k) { fail("M2", `${s.slug} ${p.skill}: the mock page sends "${k}"`); break; }
      }
  for (const c of w.practiceClient) {
    if (leak(c, ["modelAnswer"])) { fail("M2", "a practice page sends a model answer"); break; }
  }
  for (const [p, t] of w.files) if (p.startsWith("src/app/") && /payload:\s*it\.payload\b/.test(t)) fail("M2", `${p} passes a raw item payload to the browser`);
  const mockPage = src("src/app/(app)/practice/[exam]/mock/page.tsx");
  if (!/toMockClientItem/.test(mockPage)) fail("M2", "the mock page does not use toMockClientItem");
  // ── M3 timer ──
  const runner = src("src/components/ch/MockFormRunner.tsx");
  if (!/setInterval\(/.test(runner) || !/role="timer"/.test(runner)) fail("M3", "the mock has no visible countdown");
  if (!/now >= endsAt\) endStep\(\)/.test(runner)) fail("M3", "the part does not close at 0:00");
  if (!/if \(last\) \{\s*void finish\(\);/.test(runner)) fail("M3", "the last part does not submit on its own");
  if (/MockRunner/.test([...w.files.keys()].join("\n").replace(/MockFormRunner/g, ""))) fail("M3", "the old untimed MockRunner is still in src");
  // ── M4 level ──
  const words = [runner, mockPage, src("src/lib/ch/mock-shared.ts")].join("\n").replace(/never (a )?pass or (a )?fail/gi, "");
  const pf = words.match(/\b(pass(ed)?|fail(ed)?)\b/i);
  if (pf) fail("M4", `the mock speaks of "${pf[0]}"`);
  if (!/Estimated level/.test(runner)) fail("M4", "the review shows no estimated level per part");
  // RR-449: the owner's label, exactly, in the shared module, and rendered as the caption of the estimate table
  const sharedMod = w.files.get("src/lib/ch/mock-shared.ts") ?? "";
  if (!sharedMod.includes('ESTIMATE_LABEL = "AlmiWorld estimate — not a fide result"') || !/<caption[^>]*>\s*\{ESTIMATE_LABEL\}\s*<\/caption>/.test(runner))
    fail("M4", 'the estimated levels are not labelled "AlmiWorld estimate — not a fide result"');
  // RR-449: live showed "90minutes": the server render dropped the space after {total}. Every "{…} minutes" in a page
  // must carry an explicit {" "}.
  for (const [p, t] of w.files) if (p.startsWith("src/app/") && p.endsWith(".tsx") && /\}[ \t]+minutes\b/.test(t)) fail("M3", `${p}: "{…} minutes" without {" "} renders as "90minutes"`);
  const e = w.estimate;
  const all = (n: number, share: number, level?: string) => Array.from({ length: n }, () => ({ share, level }));
  const cases: [string, ReturnType<typeof estimateLevel>, string][] = [
    ["all right, A2–B1 mixed", e("a2-b1", [...all(4, 1, "A2"), ...all(4, 1, "B1")]), "B1"],
    ["A2 right, B1 wrong", e("a2-b1", [...all(4, 1, "A2"), ...all(4, 0, "B1")]), "A2"],
    ["all wrong", e("a2-b1", [...all(4, 0, "A2"), ...all(4, 0, "B1")]), "below A2"],
    ["unlevelled 80 %", e("a1-a2", [...all(4, 1), ...all(1, 0)]), "A2"],
    ["unlevelled 60 %", e("a1-a2", [...all(3, 1), ...all(2, 0)]), "A1"],
  ];
  for (const [name, got, want] of cases) {
    const g = got ? (got.below ? `below ${got.level}` : got.level) : "none";
    if (g !== want) fail("M4", `estimate "${name}": ${g}, expected ${want}`);
  }
  // ── M5 AI grading ──
  if (!/gradeProductive\(\{ itemId: id, response: text \}\)/.test(runner)) fail("M5", "the mock does not send writing/speaking to the AI grader by id");
  if (/selfScore|\bRATINGS\b|RATING_PCT|name="mock-rate"/.test(runner)) fail("M5", "the mock still self-rates");
  const shared = src("src/components/ch/shared.ts");
  if (!/JSON\.stringify\(\{ itemId: body\.itemId, response: body\.response \}\)/.test(shared)) fail("M5", "gradeProductive does not post { itemId, response }: the grade route answers 400 Missing itemId");
  const composer = src("src/components/ch/ProductiveComposer.tsx");
  if (!/gradeProductive\(\{ itemId: item\.id, response: text \}\)/.test(composer)) fail("M5", "practice AI feedback does not send the item id");
  // ── M6 model answers after submit ──
  if (!/clientPayload\(it, "practice"\)/.test(src("src/app/(app)/practice/[exam]/[skill]/page.tsx"))) fail("M6", "the practice page does not strip the model answer");
  if (!/saved && model \?/.test(composer)) fail("M6", "practice shows the model answer before the task is submitted");
  if (!/modelAnswer: modelAnswerOf\(item\)/.test(src("src/app/api/ch/grade/route.ts"))) fail("M6", "the AI grade reply has no model answer");
  if (!/gradeMockSitting/.test(src("src/app/api/ch/mock/submit/route.ts")) || !/hasPaidAccess/.test(src("src/app/api/ch/mock/submit/route.ts"))) fail("M6", "the mock is not marked (paid only) at Finish");
  return fails;
}

// ── faults ──
type Fault = [rule: string, apply: (w: World) => void];
const firstListening = (w: World) => w.raw.find((r) => r.item.skill === "LISTENING")!;
const firstProductive = (w: World, bundle?: string) => w.raw.find((r) => !isObjectiveTask(r.item.taskType) && r.item.active !== false && (!bundle || r.bundle === bundle))!;
const setFile = (w: World, p: string, f: (s: string) => string) => {
  const before = w.files.get(p)!;
  const after = f(before);
  if (after === before) throw new Error(`fault did not change ${p}`);
  w.files.set(p, after);
};
const FAULTS: Record<string, Fault> = {
  "missing-clip": ["A1", (w) => { const u = (firstListening(w).item.payload as { audioUrl: string }).audioUrl; w.audio.set(u, { ...w.audio.get(u)!, exists: false }); }],
  "wav-url": ["A1", (w) => { const r = firstListening(w); r.item = { ...r.item, payload: { ...(r.item.payload as object), audioUrl: "/audio/ch/x.wav" } }; }],
  "not-mp3": ["A1", (w) => { const u = (firstListening(w).item.payload as { audioUrl: string }).audioUrl; w.audio.set(u, { ...w.audio.get(u)!, mp3: false }); }],
  "gitignored": ["A1", (w) => { for (const [u, a] of w.audio) w.audio.set(u, { ...a, ignored: true }); }],
  "speech-api": ["A1", (w) => setFile(w, "src/components/ch/PracticeAudio.tsx", (s) => s + "\nconst u = new SpeechSynthesisUtterance('x');\n")],
  "pack-task-missing": ["C1", (w) => { const t = w.packTasks[0]; w.raw = w.raw.filter((r) => !(r.bundle === t.bundle && r.item.title === t.title)); }],
  "title-still-code": ["C1", (w) => { const t = w.packTasks.find((x) => !x.held)!; const r = w.raw.find((x) => x.bundle === t.bundle && x.item.title === t.title)!; r.item = { ...r.item, title: t.code }; }],
  "held-title-code": ["C1", (w) => { const t = w.packTasks.find((x) => x.held)!; const r = w.raw.find((x) => x.bundle === t.bundle && x.item.title === t.title)!; r.item = { ...r.item, title: t.code }; }],
  "points-english": ["C1", (w) => { const t = w.packTasks[0]; const r = w.raw.find((x) => x.bundle === t.bundle && x.item.title === t.title)!; r.item = { ...r.item, payload: { ...(r.item.payload as object), criteria: ["all fields", "short and clear"] } }; }],
  "pack-task-edited": ["C1", (w) => { const t = w.packTasks[0]; const r = w.raw.find((x) => x.item.title === t.title)!; r.item = { ...r.item, payload: { ...(r.item.payload as object), stimulus: t.task + " " } }; }],
  "model-missing": ["C2", (w) => { const r = firstProductive(w, "telc-goethe-german-writing"); const { modelAnswer, ...rest } = r.item.payload as Record<string, unknown>; void modelAnswer; r.item = { ...r.item, payload: rest }; }],
  "model-edited": ["C2", (w) => { const r = firstProductive(w, "fide-french-speaking"); r.item = { ...r.item, payload: { ...(r.item.payload as object), modelAnswer: { text: "Bonjour." } } }; }],
  "stimulus-empty": ["C3", (w) => { const r = w.raw.find((x) => x.item.title === "Sich beim Verein anmelden")!; const { stimulus, ...rest } = r.item.payload as Record<string, unknown>; void stimulus; r.item = { ...r.item, payload: rest }; }],
  "dup-title": ["C4", (w) => { w.raw.push({ ...w.raw[0], item: { ...w.raw[0].item } }); }],
  "wrong-order": ["M1", (w) => { w.sittings[0].parts.reverse(); }],
  "short-part": ["M1", (w) => { w.sittings[0].parts[0].items.pop(); }],
  "wrong-level": ["M1", (w) => { const s = w.sittings.find((x) => x.slug === "fide-german" && x.pair === "a1-a2")!; const b1 = w.raw.find((r) => r.bundle === "fide-german-reading" && r.item.cefr === "B1")!; s.parts[2].items[0] = b1.item; }],
  "leak-model": ["M2", (w) => { const p = w.sittings[0].parts[1]; p.client[0] = { ...(p.client[0] as object), payload: { modelAnswer: { text: "x" } } }; }],
  "leak-key": ["M2", (w) => { const p = w.sittings[0].parts[0]; p.client[0] = { ...(p.client[0] as object), answer: { type: "MCQ_SINGLE", correctIndex: 0 } }; }],
  "leak-transcript": ["M2", (w) => { const p = w.sittings[0].parts[0]; p.client[0] = { ...(p.client[0] as object), payload: { transcript: "x" } }; }],
  "practice-model": ["M2", (w) => { w.practiceClient[0] = { modelAnswer: { text: "x" } }; }],
  "raw-payload": ["M2", (w) => setFile(w, "src/app/(app)/practice/[exam]/[skill]/page.tsx", (s) => s.replace(`clientPayload(it, "practice")`, "it.payload"))],
  "no-timer": ["M3", (w) => setFile(w, "src/components/ch/MockFormRunner.tsx", (s) => s.replace("setInterval(", "setTimeout("))],
  "no-move-on": ["M3", (w) => setFile(w, "src/components/ch/MockFormRunner.tsx", (s) => s.replace("now >= endsAt) endStep()", "now >= endsAt) setPhase(\"done\")"))],
  "old-runner": ["M3", (w) => { w.files.set("src/components/ch/MockRunner.tsx", "export {}"); }],
  "minutes-run-together": ["M3", (w) => setFile(w, "src/app/(app)/practice/[exam]/mock/page.tsx", (s) => s.replace('{total}{" "}minutes', "{total} minutes"))],
  "no-estimate-label": ["M4", (w) => setFile(w, "src/components/ch/MockFormRunner.tsx", (s) => s.replace("{ESTIMATE_LABEL}", "Your result"))],
  "pass-fail": ["M4", (w) => setFile(w, "src/components/ch/MockFormRunner.tsx", (s) => s.replace("Estimated level: ${levelWords(est)}", "${est ? \"Passed\" : \"Failed\"}"))],
  "bad-estimate": ["M4", (w) => { w.estimate = () => ({ level: "B1", below: false }); }],
  "self-rating": ["M5", (w) => setFile(w, "src/components/ch/MockFormRunner.tsx", (s) => s + "\nconst RATINGS = [\"CLEAR\"];\n")],
  "no-itemid": ["M5", (w) => setFile(w, "src/components/ch/shared.ts", (s) => s.replace("JSON.stringify({ itemId: body.itemId, response: body.response })", "JSON.stringify(body)"))],
  "model-before-submit": ["M6", (w) => setFile(w, "src/components/ch/ProductiveComposer.tsx", (s) => s.replace("saved && model ?", "model ?"))],
  "unpaid-mock": ["M6", (w) => setFile(w, "src/app/api/ch/mock/submit/route.ts", (s) => s.split("hasPaidAccess").join("isSignedIn"))],
};

const red = process.argv.find((a) => a.startsWith("--red="))?.slice(6);
if (!red) {
  const w = load();
  const fails = check(w);
  const sitCount = w.sittings.length;
  const noModel = w.raw.filter((r) => r.item.active !== false && !isObjectiveTask(r.item.taskType) && !(r.item.payload as { modelAnswer?: unknown }).modelAnswer).length;
  console.log(`=== RR-447 gate — ${w.raw.length} items · ${w.audio.size} clips · ${w.packTasks.length} pack tasks · ${sitCount} mock sittings drawn · productive without a model answer: ${noModel} · item ids unique: ${new Set(w.raw.map((r) => stableItemId(r.item))).size === w.raw.length} · exams ${ALL_EXAMS.length} ===`);
  if (fails.length) {
    const byRule: Record<string, number> = {};
    for (const f of fails) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
    console.log(`failures by rule: ${JSON.stringify(byRule)}`);
    for (const f of fails.slice(0, 40)) console.log(`✗ ${f.rule}  ${f.msg}`);
    if (fails.length > 40) console.log(`… ${fails.length - 40} more`);
    process.exit(1);
  }
  console.log("✓ A1 audio · C1 pack tasks · C2 model answers · C3 stimulus · C4 unique · M1 sittings · M2 no leak · M3 countdown + move-on · M4 estimated level, never pass/fail · M5 AI grading · M6 model answers after submit");
} else {
  const names = red === "all" ? Object.keys(FAULTS) : red.split(",");
  let missed = 0;
  const base = load();
  if (check(base).length) { console.error("✗ the real sources are not GREEN; fix that first"); process.exit(1); }
  for (const n of names) {
    const f = FAULTS[n];
    if (!f) { console.error(`unknown fault ${n}`); process.exit(2); }
    const w = load();
    f[1](w);
    const fails = check(w);
    const own = fails.filter((x) => x.rule === f[0]);
    if (!own.length) missed++;
    console.log(`${own.length ? "RED  " : "MISS "} --red=${n.padEnd(20)} → ${f[0]}  ${own[0]?.msg ?? (fails[0] ? `(only ${fails[0].rule}: ${fails[0].msg})` : "nothing failed")}`);
  }
  if (missed) { console.log(`\n✗ ${missed} fault(s) were NOT caught by their own rule`); process.exit(1); }
  console.log(`\n✓ all ${names.length} injected fault(s) turned the gate RED by their own rule`);
}
