// RR-447 / RR-447b · Put the owner's content into the item bundles, once. The wording is final and is never edited here.
//
//   npx tsx scripts/items/apply-rr447-content.mts          apply (idempotent: a second run changes nothing)
//   npx tsx scripts/items/apply-rr447-content.mts --check  exit 1 if anything is still to apply
//
// Sources (copied verbatim from the owner's factory folder into scripts/items/raw/rr447/):
//   almiswiss_fide_models_content.json        18 new fide tasks (mock A: 3 writing + 6 speaking per language), each with
//                                             a model answer and marking points
//   almiswiss_models_fide_{german,french}_{writing,speaking}.json   498 model answers (+ stimulusToAdd for 19 items)
//   almiswiss_models_other_bundles.json       180 model answers for the 12 smaller bundles
//
// What it does, and nothing else:
//   1. payload.modelAnswer = { text } on every item that the packs name (match: bundle + exact title).
//   2. payload.stimulus = stimulusToAdd on the 19 fide-german-speaking items that had no task text.
//   3. The 18 new tasks are appended to their bundle (keyed by title: added once, never twice).
//   4. Listening audioUrl /audio/ch/<stem>.wav → /audio/ch/<stem>.mp3 (the Edge-voice clips that are now committed).
//   5. RR-449 (owner, 17 Dec): almiswiss_mockA_titles_fix.json gives the 18 mock-A tasks their display title and final
//      marking points (in German / French). The marking points replace payload.modelAnswer.markingPoints AND
//      payload.criteria, which step 3 had copied from the same English list. A task is changed only if it is still
//      exactly the pack's task. A title that is ALREADY the title of another task in the same bundle is HELD: item ids
//      are a hash of language|track|exam|skill|title, so it would give two tasks one id. Those tasks keep their code as
//      title (marking points still applied) until the owner gives another wording.
//   6. RR-449 B (owner, 17 Dec 16:35): almiswiss_mockA_titles_rr449.json gives the two held tasks their own titles.
// No question text, option, answer, transcript or existing payload field is changed. The edit is made in the TEXT of
// each bundle (so the diff shows only what was added), and then PROVED: every bundle is parsed again and must equal
// the original items plus exactly these additions.
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

const ROOT = process.cwd();
const ITEMS = path.join(ROOT, "src", "data", "items");
const RAW = path.join(ROOT, "scripts", "items", "raw", "rr447");
const CHECK = process.argv.includes("--check");

type Json = Record<string, unknown>;
interface Item { language: string; track: string; exam: string; skill: string; taskType: string; title: string; payload: Json; active?: boolean; [k: string]: unknown }
const read = (f: string) => JSON.parse(fs.readFileSync(f, "utf8"));

// ── the packs ──
interface ModelRow { bundle: string; title: string; modelAnswer: string; stimulusToAdd?: string }
const MODEL_FILES = [
  "almiswiss_models_fide_german_writing.json",
  "almiswiss_models_fide_german_speaking.json",
  "almiswiss_models_fide_french_writing.json",
  "almiswiss_models_fide_french_speaking.json",
  "almiswiss_models_other_bundles.json",
];
export const MODEL_ROWS: ModelRow[] = MODEL_FILES.flatMap((f) => read(path.join(RAW, f)).items as ModelRow[]);

interface PackTask {
  title: string; exam: "FIDE_GERMAN" | "FIDE_FRENCH"; skill: "WRITING" | "SPEAKING"; taskType: string; part: string; mockForm: string;
  payload: { task: string; kind: string; modelAnswer: { text: string; markingPoints: string[] }; wordRange?: [number, number]; prepSeconds?: number; speakSeconds?: number };
}
const PACK = read(path.join(RAW, "almiswiss_fide_models_content.json")) as { items: Record<string, PackTask[]> };

// RR-449: the owner's title + marking-point fix for the 18 mock-A tasks, keyed by the pack code (verbatim copy).
interface TitleFix { code: string; title: string; markingPoints: string[] }
export const TITLE_FIX = new Map<string, TitleFix>(
  (read(path.join(RAW, "almiswiss_mockA_titles_fix.json")).items as TitleFix[]).map((x) => [x.code, x]),
);
/** Codes whose new title already belongs to another task in the same bundle (an id collision): title held, see step 5. */
export const HELD_TITLES = new Set(["CH-GE-S-MA-2", "CH-FR-S-MA-2"]);
/** The owner's own wording for the held tasks (step 6). */
export const HELD_OVERRIDE = new Map<string, string>(
  (read(path.join(RAW, "almiswiss_mockA_titles_rr449.json")).items as { code: string; title: string }[]).map((x) => [x.code, x.title]),
);
if ([...HELD_OVERRIDE.keys()].some((c) => !HELD_TITLES.has(c))) throw new Error("an RR-449 override names a task that is not held");

const DIFFICULTY: Record<string, string> = { A1: "FOUNDATION", A2: "CORE", B1: "STRETCH" };
/** The level a pack task is pitched at, read from its part ("Schreiben A1–A2" → A1: fide's A1–A2 form starts at A1). */
const levelOf = (part: string) => (part.match(/\b(A1|A2|B1)\b/) ?? [])[1];

/** The task as the pack gives it (title = code, English marking points). */
export function packItem(t: PackTask): { bundle: string; item: Item } {
  const de = t.exam === "FIDE_GERMAN";
  const cefr = levelOf(t.part);
  if (!cefr) throw new Error(`${t.title}: no level in part "${t.part}"`);
  const p = t.payload;
  const writing = t.skill === "WRITING";
  const prompt = writing
    ? de ? `Schreiben Sie ${p.wordRange![0]} bis ${p.wordRange![1]} Wörter.` : `Écrivez ${p.wordRange![0]} à ${p.wordRange![1]} mots.`
    : de ? `Sprechen Sie mindestens ${p.speakSeconds} Sekunden.` : `Parlez pendant au moins ${p.speakSeconds} secondes.`;
  const payload: Json = {
    stimulus: p.task,
    criteria: p.modelAnswer.markingPoints,
    ...(writing ? { wordRange: p.wordRange } : { minSeconds: p.speakSeconds, prepSeconds: p.prepSeconds }),
    kind: p.kind,
    part: t.part,
    mockForm: t.mockForm,
    modelAnswer: { text: p.modelAnswer.text, markingPoints: p.modelAnswer.markingPoints },
  };
  return {
    bundle: `fide-${de ? "german" : "french"}-${t.skill.toLowerCase()}.json`,
    item: {
      language: de ? "DE" : "FR", track: "CITIZENSHIP", exam: "FIDE", skill: t.skill, taskType: t.taskType,
      difficulty: DIFFICULTY[cefr], cefr, title: t.title, prompt, payload, answer: null, maxPoints: 0,
    },
  };
}
/** The task as it must be served: the pack's task with the owner's RR-449 fix (title, marking points, criteria). */
export function newItem(t: PackTask): { bundle: string; code: string; item: Item; original: Item } {
  const base = packItem(t);
  const fix = TITLE_FIX.get(t.title);
  if (!fix) throw new Error(`${t.title}: no entry in almiswiss_mockA_titles_fix.json`);
  const item = structuredClone(base.item);
  item.title = HELD_TITLES.has(t.title) ? HELD_OVERRIDE.get(t.title) ?? t.title : fix.title;
  const ma = item.payload.modelAnswer as { text: string; markingPoints: string[] };
  item.payload = { ...item.payload, criteria: [...fix.markingPoints], modelAnswer: { text: ma.text, markingPoints: [...fix.markingPoints] } };
  return { bundle: base.bundle, code: t.title, item, original: base.item };
}
export const NEW_ITEMS = Object.values(PACK.items).flat().map(newItem);
if (TITLE_FIX.size !== NEW_ITEMS.length || NEW_ITEMS.some((n) => !TITLE_FIX.has(n.code))) throw new Error("the title fix does not name exactly the pack's tasks");

// ── text edits ──
function insertIntoPayload(text: string, title: string, key: string, value: unknown, eol: string): string {
  const needle = `"title": ${JSON.stringify(title)},`;
  const at = text.indexOf(needle);
  if (at < 0 || text.indexOf(needle, at + 1) >= 0) throw new Error(`title not found exactly once: ${title}`);
  const open = text.indexOf(`"payload": {`, at);
  const nextItem = text.indexOf(`"title": `, at + needle.length);
  if (open < 0 || (nextItem >= 0 && open > nextItem)) throw new Error(`no payload after title ${title}`);
  const lineStart = text.lastIndexOf("\n", open) + 1;
  const indent = text.slice(lineStart, open) + "  ";
  const body = JSON.stringify(value, null, 2).split("\n").join(eol + indent);
  const after = open + `"payload": {`.length;
  return text.slice(0, after) + eol + indent + `${JSON.stringify(key)}: ${body},` + text.slice(after);
}

/** Replace the whole text of the one item whose title is `title` with `item`, in appendItem's format. */
function replaceItem(text: string, title: string, item: Item, eol: string): string {
  const needle = `"title": ${JSON.stringify(title)},`;
  const at = text.indexOf(needle);
  if (at < 0 || text.indexOf(needle, at + 1) >= 0) throw new Error(`title not found exactly once: ${title}`);
  const start = text.lastIndexOf(eol + "  {" + eol, at);
  if (start < 0) throw new Error(`no item start before ${title}`);
  const open = start + eol.length + 2;
  let depth = 0, inStr = false, end = -1;
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  if (end < 0 || end < at) throw new Error(`no item end after ${title}`);
  const body = JSON.stringify(item, null, 2).split("\n").map((l) => "  " + l).join(eol);
  return text.slice(0, start + eol.length) + body + text.slice(end);
}

function appendItem(text: string, item: Item, eol: string): string {
  const end = text.lastIndexOf("]");
  const head = text.slice(0, end).replace(/\s+$/, "");
  const body = JSON.stringify(item, null, 2).split("\n").map((l) => "  " + l).join(eol);
  return head + "," + eol + body + eol + text.slice(end);
}

// ── RR-449: a held title must really belong to another task, and no other new title may ──
for (const n of NEW_ITEMS) {
  const bundleItems = read(path.join(ITEMS, n.bundle)) as Item[];
  const fixTitle = TITLE_FIX.get(n.code)!.title;
  const others = bundleItems.filter((it) => it.title === fixTitle && it.title !== n.code && !(it.payload.mockForm === "A" && it.title === n.item.title));
  if (HELD_TITLES.has(n.code) !== others.length > 0) throw new Error(`${n.code}: HELD_TITLES is wrong (the title "${fixTitle}" is used by ${others.length} other task(s))`);
  const ov = HELD_OVERRIDE.get(n.code);
  if (ov && bundleItems.some((it) => it.title === ov && it.title !== n.item.title)) throw new Error(`${n.code}: the RR-449 title "${ov}" is already used in ${n.bundle}`);
}

// ── plan + apply ──
const files = fs.readdirSync(ITEMS).filter((f) => f.endsWith(".json")).sort();
const rowsBy = new Map<string, ModelRow[]>();
for (const r of MODEL_ROWS) rowsBy.set(`${r.bundle}.json`, [...(rowsBy.get(`${r.bundle}.json`) ?? []), r]);
const unknownBundles = [...rowsBy.keys()].filter((b) => !files.includes(b));
if (unknownBundles.length) throw new Error(`packs name bundles that do not exist: ${unknownBundles.join(", ")}`);

let pending = 0;
const report = { models: 0, stimuli: 0, added: 0, fixed: 0, audio: 0, unmatched: [] as string[], alreadyDone: 0 };
for (const f of files) {
  const full = path.join(ITEMS, f);
  const before = fs.readFileSync(full, "utf8");
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  const orig = JSON.parse(before) as Item[];
  const expected = structuredClone(orig);
  let text = before;
  const fixedIdx = new Set<number>();

  for (const r of rowsBy.get(f) ?? []) {
    const idx = orig.findIndex((it) => it.title === r.title);
    if (idx < 0 || orig.filter((it) => it.title === r.title).length !== 1) { report.unmatched.push(`${r.bundle} · ${r.title}`); continue; }
    const it = orig[idx];
    if (r.stimulusToAdd !== undefined) {
      if (it.payload.stimulus === undefined) {
        text = insertIntoPayload(text, r.title, "stimulus", r.stimulusToAdd, eol);
        expected[idx].payload = { stimulus: r.stimulusToAdd, ...expected[idx].payload };
        report.stimuli++;
      } else if (it.payload.stimulus !== r.stimulusToAdd) throw new Error(`${r.title}: has a DIFFERENT stimulus already`);
    }
    if (it.payload.modelAnswer === undefined) {
      text = insertIntoPayload(text, r.title, "modelAnswer", { text: r.modelAnswer }, eol);
      expected[idx].payload = { modelAnswer: { text: r.modelAnswer }, ...expected[idx].payload };
      report.models++;
    } else if (!isDeepStrictEqual(it.payload.modelAnswer, { text: r.modelAnswer })) throw new Error(`${r.title}: has a DIFFERENT model answer already`);
    else report.alreadyDone++;
  }

  for (const n of NEW_ITEMS.filter((x) => x.bundle === f)) {
    const byNew = orig.filter((it) => it.title === n.item.title);
    if (byNew.length === 1 && isDeepStrictEqual(byNew[0], n.item)) continue; // already applied
    const byCode = orig.filter((it) => it.title === n.code);
    if (n.code !== n.item.title && byNew.length > 0) throw new Error(`${n.code}: the title "${n.item.title}" belongs to another task in ${f} (add it to HELD_TITLES)`);
    if (byCode.length === 0) {
      text = appendItem(text, n.item, eol);
      expected.push(structuredClone(n.item));
      report.added++;
    } else if (byCode.length === 1 && (isDeepStrictEqual(byCode[0], n.original) || isDeepStrictEqual(byCode[0], { ...n.item, title: n.code }))) {
      // (the second case: a held task that already has the owner's marking points and now gets its RR-449 title)
      // RR-449: still exactly the pack's task → title, criteria and model-answer marking points from the owner's fix.
      const idx = orig.indexOf(byCode[0]);
      text = replaceItem(text, n.code, n.item, eol);
      expected[idx] = structuredClone(n.item);
      fixedIdx.add(idx);
      report.fixed++;
    } else throw new Error(`${n.code}: present with OTHER content`);
  }

  if (f.includes("-listening")) {
    expected.forEach((it, i) => {
      const u = it.payload.audioUrl;
      if (typeof u === "string" && /^\/audio\/ch\/[a-z0-9-]+\.wav$/.test(u)) {
        const mp3 = u.replace(/\.wav$/, ".mp3");
        const needle = `"audioUrl": ${JSON.stringify(u)}`;
        if (text.split(needle).length !== 2) throw new Error(`${f}: audioUrl ${u} not exactly once`);
        text = text.replace(needle, `"audioUrl": ${JSON.stringify(mp3)}`);
        expected[i].payload = { ...expected[i].payload, audioUrl: mp3 };
        report.audio++;
      }
    });
  }

  if (text === before) continue;
  // PROOF: the edited text parses to the original items plus exactly the additions above, in key order too.
  const after = JSON.parse(text) as Item[];
  if (!isDeepStrictEqual(after, expected)) throw new Error(`${f}: the edited bundle is not the original plus the additions`);
  for (let i = 0; i < orig.length; i++) {
    if (fixedIdx.has(i)) continue; // proved above: the pre-image is the pack's task, the result is newItem()
    const a = after[i], o = orig[i];
    for (const k of Object.keys(o)) if (k !== "payload" && !isDeepStrictEqual(a[k], o[k])) throw new Error(`${f}: ${o.title}: ${k} changed`);
    for (const k of Object.keys(o.payload)) if (k !== "audioUrl" && !isDeepStrictEqual(a.payload[k], o.payload[k])) throw new Error(`${f}: ${o.title}: payload.${k} changed`);
  }
  pending++;
  if (!CHECK) fs.writeFileSync(full, text);
}

const summary = `models attached ${report.models} · stimuli added ${report.stimuli} · new tasks added ${report.added} · mock-A titles/points fixed ${report.fixed} · audioUrl → mp3 ${report.audio} · already applied ${report.alreadyDone} · unmatched ${report.unmatched.length}`;
if (report.unmatched.length) {
  console.error(`✗ ${summary}\n  ${report.unmatched.join("\n  ")}`);
  process.exit(1);
}
if (CHECK) {
  console.log(pending ? `✗ ${pending} bundle(s) still to apply · ${summary}` : `✓ applied · ${summary}`);
  process.exit(pending ? 1 : 0);
}
console.log(`${pending ? "✓ written" : "✓ nothing to do"} · ${pending} bundle(s) · ${summary}`);
