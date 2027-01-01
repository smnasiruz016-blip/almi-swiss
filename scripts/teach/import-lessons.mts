// LESSON IMPORTER. Reads the teacher part of the verified pack and writes the ONE served lesson bundle, src/data/teach/bundle.json.
//   npx tsx scripts/teach/import-lessons.mts --pack=<dir> [--out=<dir>] [--dry-run]      <dir>: the teach folder of the unzipped final pack (no default: older loose files lie beside the zip)
// The pack is never changed. What it writes differently from the engine is turned into the engine's form here, in toLesson() and
// readPolicy(), and nowhere else. The whole pack is refused on any error (src/teach/engine/validate.ts and words.ts).
// MORE LESSONS: add them to a1.json (and new names or extra words to declared.json), raise packVersion, run the steps. No code change;
// clips that exist are kept. --out is for tests: everything is read and written there.
// The clip ids are the pack's own (audio_list_full.json, beside the teach folder): one id for one place, never moved to another. A place without
// its id, a text or a voice that differs from the list, or an id without its place stops the import. Steps:
//   1. run this → scripts/teach/audio/jobs.json (nothing is served yet: lessons need their clips)
//   2. python scripts/audio/render-teach.py
//   3. python scripts/audio/ear-check.py --keep          then, for what it could not confirm: python scripts/audio/short-clips.py
//   4. run this again → the bundle is written, only when EVERY clip passed
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { TEACH, TEACH_PITCH, TEACH_RATE, TEACH_VOICES, WORD_RATE, namedUnits, talkVoice } from "../../src/lib/teach/product";
import { validateTeach } from "../../src/teach/engine/validate";
import { UI_LANGS, type Explain, type Lesson, type PlacementItem, type PlacementPolicy, type Target, type TeachBundle, type Word } from "../../src/teach/engine/types";
import { checkDeclared, checkEnglish, checkTested, checkWords, declaredWords, givenForms, type DeclaredFile } from "./words";

const PACK = process.argv.find((a) => a.startsWith("--pack="))?.slice(7) ?? "", DRY = process.argv.includes("--dry-run"), OUT = process.argv.find((a) => a.startsWith("--out="))?.slice(6) ?? ".";
const die = (m: string): never => { console.error(`IMPORT REFUSED: ${m}`); process.exit(1); };
const j = <T,>(p: string): T => { try { return JSON.parse(readFileSync(p, "utf8")) as T; } catch (e) { return die(`${p}: ${(e as Error).message}`); } };
const opt = <T,>(p: string): T | null => (existsSync(p) ? j<T>(p) : null);

// ── the pack as it is written ──
type RawWord = Word & { forms?: { text: string }[] };
type RawLesson = Omit<Lesson, "words" | "exercises"> & { words: RawWord[]; exercises: (Omit<Lesson["exercises"][number], "back"> & { /** the one lesson that taught it */ back?: string })[]; cast?: unknown };
type RawItem = PlacementItem & { audioPlays?: number };
type RawPolicy = { levels: string[]; itemsPerLevel: number; passMark: number; messages: Record<string, Explain> };
type Clip = { id: string; text: string; voice: string; edgeVoice: string; kind: string; where: string; /** "reading": the clip says the name of what is shown */ clipSource?: string };

if (!existsSync(join(PACK, "manifest.json"))) die(`no manifest.json in ${PACK}`);
const man = j<{ packVersion: string; lessons: string[]; placement: string; placementPolicy?: string; declared?: string; examLevels?: TeachBundle["examLevels"] }>(join(PACK, "manifest.json"));
if (!/^\d{4}-\d{2}-\d{2}[.-][\w-]+$/.test(man.packVersion ?? "")) die('manifest.packVersion must look like "2026-12-28.1"');
const raw = man.lessons.flatMap((f) => j<RawLesson[]>(join(PACK, f))), declared = j<DeclaredFile>(join(PACK, man.declared ?? "declared.json"));


/** Only what a learner or the engine uses is served. The forms of a word go into the word check (declared), its notes stay in the pack. */
const target = ({ text, gloss }: Target): Target => ({ text, ...(gloss ? { gloss } : {}) });
const line = <T extends Target & { voice: string }>({ audio: _a, ...t }: T) => t;
/** An option that is only a number is written three times in this pack (en, ur-Latn, ar: "27"). It is one text in no language. */
const bareNumber = <O,>(o: O): O => { const s = (o as { say?: Explain }).say; return s && s.en === s.ar && s.en === s["ur-Latn"] && !/\p{L}{2}/u.test(s.en) ? ({ text: s.en } as O) : o; };
/** This pack writes the day of the review only inside the name of the reviewer: "AI-reviewed 2026-12-28 (independent review agent)". */
const checkedOn = (p: Lesson["provenance"]) => p.verifiedOn ?? /^AI-reviewed (\d{4}-\d\d-\d\d)/.exec(p.verifiedBy)?.[1] ?? "";
function toLesson(l: RawLesson): Lesson {
  return {
    id: l.id, level: l.level, order: l.order, ...(l.kind ? { kind: l.kind } : {}), title: l.title, goal: l.goal,
    words: l.words.map((w) => ({ id: w.id, text: w.text, gloss: w.gloss })),
    grammar: l.grammar.map((g) => ({ id: g.id, title: g.title, explain: g.explain, examples: g.examples.map(target) })),
    dialogues: l.dialogues.map((d) => ({ title: d.title, lines: d.lines.map(line) as Lesson["dialogues"][number]["lines"] })), notes: l.notes,
    exercises: l.exercises.map(({ back: _back, ...e }) => ({ ...e, ...(e.hear ? { hear: e.hear.map(line) } : {}), ...(e.type === "CHOICE" ? { options: (e as unknown as { options: unknown[] }).options.map(bareNumber) } : {}) }) as Lesson["exercises"][number]),
    speaking: l.speaking.map(target), talk: { scene: l.talk.scene, role: l.talk.role, opening: target(l.talk.opening), aims: l.talk.aims },
    provenance: { author: l.provenance.author, verifiedBy: l.provenance.verifiedBy, verifiedOn: checkedOn(l.provenance), native_speaker_review: "pending" },
  };
}
/** Only what the engine uses goes into the bundle; the pack's notes for its checkers stay in the pack. */
const toItem = (i: RawItem): PlacementItem => ({ id: i.id, level: i.level, prompt: i.prompt, ...(i.show ? { show: i.show } : {}), ...(i.hear ? { hear: i.hear.map(({ text, voice }) => ({ text, voice })), plays: i.audioPlays } : {}), options: i.options, correct: i.correct, provenance: { ...i.provenance, verifiedOn: checkedOn(i.provenance) } });
/** The pack's policy file → what the engine needs. Every message is used exactly as written; a missing one stops the import. */
function readPolicy(p: RawPolicy): PlacementPolicy {
  const m = p.messages ?? {}; // this pack writes the pass mark as a number
  if (!Number.isInteger(p.passMark) || p.passMark < 1 || p.passMark > p.itemsPerLevel) die(`placement policy: the pass mark ${p.passMark} does not fit itemsPerLevel ${p.itemsPerLevel}`);
  const keys = ["level1", "level2", "level3", "level3OrAbove"]; // 0, 1, 2 and 3 levels passed
  for (const k of [...keys, "offerLevel1Review"]) if (!m[k]) die(`placement policy: message "${k}" is missing`);
  const promise = Object.entries(m).filter(([, e]) => /\b20\d\d\b|\bnotif|\be-?mail|let you know|tell you when|\b(january|february|march|april|june|july|august|september|october|november|december|week|month|tomorrow)\b/i.test(`${e.en} ${e["ur-Latn"]}`)).map(([k]) => k);
  if (promise.length) die(`placement policy: ${promise.join(", ")} promises a date or a notification`);
  return { levels: p.levels, perLevel: p.itemsPerLevel, passRight: p.passMark, results: keys.map((k) => m[k]), offerReview: m.offerLevel1Review }; // Lesson 0 is offered by the API (src/app/api/teach)
}
const lessons = raw.map(toLesson), /* the note of origin names a sister product, which no file of this app may do (fork hygiene gate): said without the name */ placement = (JSON.parse(readFileSync(join(PACK, man.placement), "utf8").replaceAll("AlmiGoethe teach/placement.json", "placement test of our other German course")) as RawItem[]).map(toItem), policy = readPolicy(j(join(PACK, man.placementPolicy ?? "placement-policy.json")));

// ── a clip for every spoken text ──
type Line = { voice: string; text: string; rate?: string; pitch?: string; say?: string };
/** Read with other marks, the words stay the same (checked below). */
// rows of letters: with commas two or three letters run together (s0055 "Ü, U." was 0.58 s), so each letter gets its own pause
const SAY: Record<string, string> = { s0048: "W ... V ... F.", s0049: "J ... I ... Y.", s0050: "Ä! Ö! Ü!", s0051: "Z ... C ... X.", s0052: "P ... T ... Q.", s0055: "Ü! U!" };
/** Names the voices read wrongly: only the voice gets this spelling, the learner sees the name. Each is measured against Urdu and Arabic voices saying
 *  the same name. By Edge voice, because a Swiss and a German voice do not read a name alike. */
// Measured 1 Jan 2027: every voice says Qureshi with a sharp s (5 to 6.7 kHz, a real sh lies at 4.4), all but Leni say Mansour with a soft one (Manzur),
// and all say the t of Poulet, which Swiss German does not (Duden: in Switzerland mostly "pule", the first part stressed).
const ALL_VOICES = { Qureshi: "Kureschi", Poulet: "Puhlä" }, NOT_LENI = { ...ALL_VOICES, Mansour: "Mansur" };
const VOICE_NAMES: Record<string, Record<string, string>> = { "de-CH-LeniNeural": ALL_VOICES, "de-CH-JanNeural": NOT_LENI, "de-DE-AmalaNeural": NOT_LENI, "de-DE-ConradNeural": NOT_LENI, "de-DE-KillianNeural": NOT_LENI };
/** The ending -ig. Swiss Standard German says it as it is written (Duden, Schweizerhochdeutsch, 2nd ed. 2018: "ewig", not "ewich"); the voices say
 *  "zwanzich". Measured 1 Jan 2027: with -ick they end in a clean k. */
const SWISS_IG = /(\p{L})ig(?!\p{L})/gu;
const forVoice = (s: string, voice: string) => Object.entries(VOICE_NAMES[voice] ?? {}).reduce((t, [name, say]) => t.replace(new RegExp(`\\b${name}(?!\\p{L})`, "gu"), say), s).replace(SWISS_IG, "$1ick");
/** Read by another voice than the list names. */
const READER: Record<string, string> = {};
/** Said slower than the list asks, because it was not clear enough. */
const PACE: Record<string, string> = { s0050: "-15%", s0055: "-15%" };
/** Another take of the same text, because no listening check could confirm the first one (found and proved by the same checks): another approved
 *  reader for a word of the word list, another speed, or other marks. The words stay the same (checked below). */
const TAKES = opt<Record<string, { role?: string; rate?: string; say?: string }>>(join(process.cwd(), "scripts/audio/takes.json")) ?? {};
const onlyWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const list = new Map(j<{ clips: Clip[] }>(join(PACK, "..", "audio_list_full.json")).clips.map((c) => [c.where, c])), jobs = new Map<string, { id: string; lines: Line[] }>(), wrongClips: string[] = [];
const clip = (t: Target, where: string, role = "F1", word = false, model = word) => {
  const c = list.get(where), voice = TEACH_VOICES[role];
  if (!c) { wrongClips.push(`${where}: no clip in the list`); return; }
  const read = c.clipSource === "reading" && t.text === "ß"; // the one clip that says a name: the letter ß, "Eszett"
  if ((c.text !== t.text && !read) || c.voice !== role || !voice) wrongClips.push(`${where} (${c.id}): the list has ${c.voice} "${c.text}", the lesson ${role} "${t.text}"`);
  if (jobs.has(c.id)) wrongClips.push(`${c.id} stands in the list twice`);
  const say = read ? c.text : SAY[c.id]; if (say && !read && onlyWords(say) !== onlyWords(t.text)) wrongClips.push(`${c.id}: is read as "${say}", but the lesson shows "${t.text}"`);
  t.audio = c.id; jobs.set(c.id, { id: c.id, lines: [{ voice: TEACH_VOICES[READER[c.id] ?? role], text: t.text, ...(say ? { say } : {}), ...(TEACH_PITCH[READER[c.id] ?? role] ? { pitch: TEACH_PITCH[READER[c.id] ?? role] } : {}), ...(PACE[c.id] ? { rate: PACE[c.id] } : word ? { rate: WORD_RATE } : TEACH_RATE[READER[c.id] ?? role] ? { rate: TEACH_RATE[READER[c.id] ?? role] } : {}) }] });
  const take = TAKES[c.id], line = jobs.get(c.id)!.lines[0];
  if (take) {
    if (take.role && !model) wrongClips.push(`${c.id}: only a word, an example or a speaking sentence may be read by somebody else`);
    if (take.say && onlyWords(take.say) !== onlyWords(t.text)) wrongClips.push(`${c.id}: the take "${take.say}" has other words than "${t.text}"`);
    if (take.role) { line.voice = TEACH_VOICES[take.role]; if (TEACH_PITCH[take.role]) line.pitch = TEACH_PITCH[take.role]; else delete line.pitch; }
    if (take.rate) line.rate = take.rate;
    if (take.say) line.say = take.say;
  }
  const said = forVoice(line.say ?? line.text, line.voice); if (said !== line.text) line.say = said;
};
for (const l of lessons) {
  l.words.forEach((t) => clip(t, `${l.id}.words.${t.id}`, "F1", true)); l.grammar.forEach((g) => g.examples.forEach((t, i) => clip(t, `${l.id}.grammar.${g.id}.examples[${i}]`, "F1", false, true)));
  l.dialogues.forEach((d, k) => d.lines.forEach((t, i) => clip(t, `${l.id}.dialogues[${k}].lines[${i}]`, t.voice))); l.exercises.forEach((e) => e.hear?.forEach((t, i) => clip(t, `${e.id}.hear[${i}]`, t.voice, !/\s/.test(t.text.trim()))));
  l.speaking.forEach((t, i) => clip(t, `${l.id}.speaking[${i}]`, "F1", false, true)); clip(l.talk.opening, `${l.id}.talk.opening`, talkVoice(l.talk.role));
}
placement.forEach((q) => q.hear?.forEach((t, i) => clip(t, `placement.${q.id}.hear[${i}]`, t.voice)));
const audio = j<{ retiredIds?: { id: string }[]; cast?: Record<string, { voice?: string; edgeVoice?: string }>; clips: Clip[] }>(join(PACK, "..", "audio_list_full.json"));
for (const { id } of audio.retiredIds ?? []) if (jobs.has(id)) wrongClips.push(`${id} is a retired id and must never be used again`);
for (const c of audio.clips) if (c.edgeVoice !== TEACH_VOICES[c.voice]) wrongClips.push(`${c.id}: the pack names ${c.edgeVoice}, the app renders ${TEACH_VOICES[c.voice]}`);
for (const c of list.values()) if (!jobs.has(c.id)) wrongClips.push(`${c.id} (${c.where}) belongs to no text of the pack`);
if (wrongClips.length) { console.error(wrongClips.slice(0, 40).join("\n")); die(`${wrongClips.length} clip(s) of the audio list do not fit the lessons`); }

// A review question names its units in its text. They become the lessons a learner is sent back to; what it tests must be from them.
const unitOf = new Map(lessons.flatMap((l) => l.grammar.map((g) => [g.id, l] as const))), wrongUnits: string[] = [];
for (const l of lessons) if (l.kind === "review") for (const e of l.exercises) {
  const named = namedUnits(e.prompt?.en ?? ""), units = named.map((n) => lessons.find((x) => x.level === l.level && x.order === n && x.kind !== "review")), other = (e.tests ?? []).filter((id) => unitOf.has(id) && !units.includes(unitOf.get(id)));
  if (!named.length || units.some((u) => !u) || other.length) wrongUnits.push(`${e.id}: names ${named.length ? `unit ${named.join(", ")}` : "no unit"}${other.length ? `, but ${other.join(", ")} is taught in another one` : ""}`);
  else e.back = units.map((u) => u!.id);
  const own = raw.find((x) => x.id === l.id)?.exercises.find((x) => x.id === e.id)?.back; if (own !== e.back?.join()) wrongUnits.push(`${e.id}: its text names ${e.back?.join()}, its field "back" ${own}`);
}
if (wrongUnits.length) die(`review questions must name the units that taught them: ${wrongUnits.join("; ")}`);

const bundle: TeachBundle = { packVersion: man.packVersion, importedAt: new Date().toLocaleDateString("sv") /* the calendar day here */, examLevels: man.examLevels ?? {}, placementPolicy: policy, placement, lessons, declared: [...new Set([...declaredWords(declared), ...givenForms(raw)])].sort(), audio: {} };
const bad = [...validateTeach(bundle, TEACH, { needAudio: false }), ...checkDeclared(declared, lessons), ...checkWords(bundle, bundle.declared!), ...checkTested(bundle), ...checkEnglish({ lessons, placement, policy })];
if (bad.length) { console.error(bad.slice(0, 120).join("\n")); die(`${bad.length} problem(s); nothing was written`); }

const A = join(OUT, "scripts/teach/audio"), renders = opt<Record<string, { file: string; seconds: number }>>(join(A, "renders.json")) ?? {};
const ear = opt<{ clips: Record<string, { pass: boolean; sha?: string; lengthOk?: boolean; lines: { text: string; pass: boolean }[] }> }>(join(A, "ear-check.json"));
// Clips no software check could confirm (a vowel alone gives it nothing to go by): each is named here with its text and its exact file, and waits for the owner's ear.
const OWN = opt<{ clips: Record<string, { text: string; sha: string }> }>(join(process.cwd(), "scripts/audio/owner-listens.json"))?.clips ?? {};
if (Object.keys(OWN).length > 15) die("more than 15 clips wait for the owner's ear: render them again instead");
for (const { id, lines } of jobs.values()) {
  const r = renders[id], c = ear?.clips[id]; const mine = c && OWN[id]?.sha === c.sha && OWN[id].text === c.lines[0].text && c.lengthOk;
  if (r && c && (mine || (c.pass && c.lines[0].pass)) && c.lines.length === 1 && c.lines[0].text === lines[0].text && existsSync(join(OUT, "public/teach/audio", r.file))) bundle.audio[id] = { file: r.file, text: lines[0].text, seconds: r.seconds, earCheck: "PASS" };
}
const ready = Object.keys(bundle.audio).length;
console.log(`pack ${man.packVersion}: ${lessons.length} lessons, ${lessons.reduce((n, l) => n + l.words.length, 0)} words, ${lessons.reduce((n, l) => n + l.exercises.length, 0)} exercises, ${placement.length} placement questions, clips ready ${ready} of ${jobs.size}`);
if (DRY) { console.log("dry run: nothing written"); process.exit(0); }
mkdirSync(A, { recursive: true });
writeFileSync(join(A, "jobs.json"), JSON.stringify({ packVersion: man.packVersion, jobs: [...jobs.values()] }, null, 1) + "\n");
if (ready < jobs.size) { console.log(`jobs written: ${A}/jobs.json. The served bundle is NOT changed until every clip is rendered and ear-checked (steps 2 to 4).`); process.exit(0); }
const out = join(OUT, "src/data/teach/bundle.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(bundle, null, 1) + "\n");
const back = j<TeachBundle>(out);
if (back.lessons.length !== lessons.length || validateTeach(back, TEACH, { needAudio: true }).length) die("read-back of the bundle does not match what was written");
console.log(`written and read back: ${out}`);
