// GERMAN HAS SPACES BETWEEN ITS WORDS (TeachConfig.spaced). Two halves: (1) every served exercise and sentence is marked, joined and compared
// word by word; (2) the rules themselves, on test sentences. Each rule has a planted fault that must be caught.
// The sentences here are test material and are never served. Run: npx tsx scripts/teach/word-languages.test.mts [--red]
import { createElement as h } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { LESSONS, TARGET_STYLE, TEACH, clientPlacement, typedAnswer } from "../../src/lib/teach/product";
import * as mark from "../../src/teach/engine/mark";
import * as path from "../../src/teach/engine/path";
import * as placement from "../../src/teach/engine/placement";
import { validateTeach } from "../../src/teach/engine/validate";
import type { Exercise, Explain, Lesson, PlacementItem, PlacementPolicy, TeachBundle } from "../../src/teach/engine/types";
import * as parts from "../../src/teach/ui/parts";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const e = (s: string): Explain => ({ en: s, "ur-Latn": `namoona ${s}`, ar: `نموذج ${s}` });
const world = () => ({ ...mark, ...path, ...placement, ...parts });
type World = ReturnType<typeof world>;

function check(w: World): string[] {
  const bad: string[] = [], need = (ok: unknown, m: string) => { if (!ok) bad.push(m); };

  // 1 · the served lessons
  need(TEACH.spaced && TARGET_STYLE.spaced, "German is not marked as a language with spaces");
  for (const l of LESSONS.lessons) for (const x of l.exercises) {
    if (x.type === "FILL") for (const a of x.accepted) { need(w.markExercise(x, ` ${a.toUpperCase()}. `, TEACH.spaced), `${x.id}: the right answer "${a}" is marked wrong`); if (/\s/.test(a) && !x.accepted.includes(a.replace(/\s/g, ""))) need(!w.markExercise(x, a.replace(/\s/g, ""), TEACH.spaced), `${x.id}: "${a}" without its spaces is marked right`); need(!w.markExercise(x, `${a}x`, TEACH.spaced), `${x.id}: "${a}x" is marked right`); }
    if (x.type === "ORDER") need(w.joined(x.order.map((i) => x.pieces[i].text), TEACH.spaced) === x.order.map((i) => x.pieces[i].text).join(" "), `${x.id}: the pieces are joined without spaces`);
  }
  for (const l of LESSONS.lessons) for (const t of l.speaking) { const n = t.text.split(/\s+/).filter((x) => /[\p{L}\d]/u.test(x)).length /* the mark after a no-break space is no word */, all = w.heardMarks(t.text, t.text, TEACH.spaced); need(all.length === n && all.every((x) => x.ok), `${t.text}: a sentence said right is not accepted word by word`); }
  if (LESSONS.lessons.length) {
    need(LESSONS.lessons.some((l) => l.order === 0) && LESSONS.placementPolicy && !LESSONS.placementPolicy.starter, "the letters lesson is missing, or the pack now names a question for it (then the API must use that rule)");
    const heard = LESSONS.placement.filter((i) => i.hear?.length), sent = heard.map((i) => JSON.stringify(clientPlacement(i)));
    need(heard.length === 3 && heard.every((i) => i.plays === 2) && sent.every((s, k) => /"hear":\["/.test(s) && !s.includes(heard[k].hear![0].text)), "the listening questions of the placement test have no sound, no limit of two plays, or send their text");
  }

  // 2 · spaces between words
  const fill = (accepted: string[]): Exercise => ({ id: "f", tests: [], prompt: e("p"), why: e("w"), type: "FILL", accepted }), ok = (a: string[], r: string) => w.markExercise(fill(a), r, true);
  need(ok(["I am"], " i  AM. ") && ok(["I'm"], "I’m") && ok(["’s"], "'s") && ok(["a bit"], "a bit") && ok(["été"], "Été.") && ok(["été"], "e\u0301te\u0301") && ok(["j'ai"], "J’ai") && ok(["ç"], "Ç"), "a right typed answer is marked wrong");
  need(!ok(["I am"], "Iam") && !ok(["a bit"], "abit") && !ok(["I am"], "I an") && !ok(["it's"], "its") && !ok(["does not"], "...") && !ok(["été"], "ete") && !ok(["français"], "francais") && !ok(["où"], "ou"), "a wrong typed answer is marked right");
  need(w.joined(["How", "do", "you spell", "it?"], true) === "How do you spell it?", "ordered words are shown without spaces");
  const heard = w.heardMarks("Hello! I'm from Lahore.", "hello I’m Lahore", true); need(heard.map((x) => `${x.ch}${+x.ok}`).join(" ") === "Hello!1 I'm1 from0 Lahore.1", `speaking is not compared word by word: ${heard.map((x) => `${x.ch}${+x.ok}`).join(" ")}`);

  // a German sentence inside an Arabic explanation is one piece, with its letters, hyphens and its mark
  const ar = html(h(w.Say, { e: { en: "", "ur-Latn": "", ar: "السؤال Wie heissen Sie? والجواب Um halb neun, am Dienstag." }, ui: "ar", tc: TARGET_STYLE })); need((ar.match(/<bdi/g) ?? []).length === 2 && ar.includes(">Wie heissen Sie?</bdi>") && ar.includes(">Um halb neun, am Dienstag</bdi>"), `a German sentence is cut in pieces inside Arabic: ${ar}`);

  // the pack's rules for typed answers: capitals do not count, ss and ß are the same; an umlaut counts (ae, oe, ue are right only where the pack lists them)
  const plain = (a: string) => a.normalize("NFD").replace(/\p{M}/gu, "");
  for (const l of LESSONS.lessons) for (const x of l.exercises) if (x.type === "FILL") for (const a of x.accepted) {
    need(w.markExercise(x, typedAnswer(a.replace(/ss/g, "ß")), TEACH.spaced), `${x.id}: ß for ss is marked wrong in "${a}"`);
    need(w.markExercise(x, a.toLowerCase(), TEACH.spaced) && w.markExercise(x, a[0].toUpperCase() + a.slice(1), TEACH.spaced), `${x.id}: capitals count in "${a}"`);
    for (const wrong of [plain(a), a.replace(/-/g, ""), a.replace(/-/g, " ")]) if (!x.accepted.includes(wrong)) need(!w.markExercise(x, wrong, TEACH.spaced), `${x.id}: "${wrong}" for "${a}" is marked right`);
  }

  // the starter lesson: open to everybody, never forced
  const L = (id: string, order: number, kind?: "review"): Lesson => ({ id, level: "A1", order, kind, title: e(id), goal: e("g"), words: [], grammar: [], dialogues: [], exercises: [], speaking: [], talk: { scene: e("s"), role: "r", opening: { text: "x" }, aims: ["a"] }, provenance: { author: "a", verifiedBy: "b", verifiedOn: "2026-12-24" } });
  const all = [L("zero", 0), L("one", 1), L("two", 2)], did = (...ids: string[]) => ids.map((lessonId) => ({ lessonId, done: true, right: 1, total: 1 })), step = (d: string[]) => { const n = w.nextStep(all, "A1", did(...d), [], 9); return n.kind === "LESSON" ? n.lesson.id : n.kind; };
  need(step([]) === "one" && step(["one"]) === "two" && step(["zero"]) === "one" && step(["one", "two"]) === "FINISHED", "the starter lesson is forced on a learner, or counted as a missing one");
  need(w.isOpen(all, "A1", [], all[0]) && w.isOpen(all, "A1", did("one"), all[0]) && w.isOpen(all, "A1", [], all[1]) && !w.isOpen(all, "A1", did("zero"), all[2]), "the starter lesson is shut, or it opens or shuts other lessons");
  const item = (id: string): PlacementItem => ({ id, level: "A1", prompt: e("p"), options: [{ text: "a" }, { text: "b" }, { text: "c" }], correct: 1, provenance: L("x", 1).provenance }), bank = [item("q1"), item("q2")];
  const pol: PlacementPolicy = { levels: ["A1"], perLevel: 2, passRight: 1, results: [e("0"), e("1")], offerReview: e("o"), starter: { item: "q1", lesson: "zero", message: e("m"), offer: e("b") } }, first = (c: number | null, p = pol) => w.starterFor(bank, p, [{ id: "q1", choice: c }, { id: "q2", choice: 1 }]);
  need(first(0)?.lesson === "zero" && first(null)?.lesson === "zero" && !first(1) && !first(0, { ...pol, starter: undefined }), "the starter lesson is offered to the wrong learner");

  // a listening question in the placement test
  const T = { ...TEACH, checkTarget: () => [] }, b = (more: Partial<PlacementItem>, p: PlacementPolicy = { ...pol, starter: undefined }, lessons: Lesson[] = []) => validateTeach({ packVersion: "2026-12-24.1", importedAt: "2026-12-26", examLevels: {}, placementPolicy: p, placement: [{ ...bank[0], ...more }, { ...bank[1], correct: 0 }], lessons, audio: {} } as TeachBundle, T, { needAudio: true });
  const voice = TEACH.voices[0]; need(b({}).length === 0, `the test bank is broken: ${b({})[0]}`);
  need(b({ hear: [{ text: "x", voice, audio: "c" }], plays: 2 }).some((x) => /not rendered/.test(x)) && b({ hear: [{ text: "x", voice: "nobody" }] }).some((x) => /is not one of/.test(x)) && b({ plays: 2 }).some((x) => /plays needs a clip/.test(x)) && b({ hear: [] }).some((x) => /nothing to hear/.test(x)), "a listening question without a checked clip or a known voice is accepted");
  need(b({}, pol).some((x) => /no starter lesson/.test(x)), "a starter lesson that does not exist is accepted");

  // what the learner reads
  const tc = { langTag: "xx", textClass: "w", readingClass: "r", script: "[A-Za-z]", scriptIn: ["ar"] as const, spaced: true }, show = (ui: "en" | "ur-Latn" | "ar") => html(h(w.T, { t: { text: "tea", gloss: { en: "tea", "ur-Latn": "chai", ar: "شاي" } }, tc, ui, gloss: true }));
  need((show("en").match(/tea/g) ?? []).length === 1 && /chai/.test(show("ur-Latn")) && /شاي/.test(show("ar")), "a word is shown twice where its meaning is the word itself, or a meaning is lost");
  const line = (ui: "ur-Latn" | "ar") => html(h(w.Say, { e: { en: "", "ur-Latn": "tea yani chai", ar: "كلمة tea" }, ui, tc })); need(!/<bdi/.test(line("ur-Latn")) && /<bdi dir="ltr" lang="xx" class="w">tea<\/bdi>/.test(line("ar")), "the taught words are marked in a script they share with the explanation, or not marked in Arabic");
  need(/<bdi>2<\/bdi>/.test(html(h(w.Listen, { t: { audio: "a.mp3", text: "1" }, ui: "en", plays: 2 }))) && !/<bdi>/.test(html(h(w.Listen, { t: { audio: "a.mp3", text: "1" }, ui: "en" }))), "the number of plays is not shown, or shown where there is no limit");
  return bad;
}

const found = check(world());
found.slice(0, 20).forEach((x) => console.log(`FAIL ${x}`));
if (found.length || !process.argv.includes("--red")) { console.log(found.length ? `WORD LANGUAGES: FAIL (${found.length})` : "WORD LANGUAGES: PASS, German is marked, joined and compared word by word"); process.exit(found.length ? 1 : 0); }

const PLANTS: [string, (w: Any) => void][] = [
  ["the rule without spaces is used for everybody", (w) => { const f = w.markExercise; w.markExercise = (x: Exercise, r: unknown) => f(x, r, false); }],
  ["pieces are never joined with a space", (w) => { w.joined = (t: string[]) => t.join(""); }],
  ["speaking is always compared by letters", (w) => { const f = w.heardMarks; w.heardMarks = (a: string, b: string) => f(a, b, false); }],
  ["the starter lesson comes first for everybody", (w) => { const f = w.nextStep; w.nextStep = (a: Lesson[], ...r: Any[]) => f(a.map((l) => ({ ...l, order: l.order + 1 })), ...r); }],
  ["the starter lesson is shut", (w) => { const f = w.isOpen; w.isOpen = (a: Lesson[], s: string, l: Any[], x: Lesson) => x.order > 0 && f(a, s, l, x); }],
  ["the starter lesson is offered to everybody", (w) => { w.starterFor = (_: unknown, p: PlacementPolicy) => p.starter ?? null; }],
  ["the starter lesson is offered to nobody", (w) => { w.starterFor = () => null; }],
  ["a word is shown twice", (w) => { w.T = ({ t, ui }: Any) => h("p", null, t.text, " ", t.gloss[ui]); }],
  ["taught words are marked in every language", (w) => { const f = w.Say; w.Say = (p: Any) => f({ ...p, tc: { ...p.tc, scriptIn: undefined } }); }],
  ["an answer without its accent is right", (w) => { const f = w.markExercise, bare = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, ""); w.markExercise = (x: Any, r: Any, s: boolean) => f(x.type === "FILL" ? { ...x, accepted: x.accepted.map(bare) } : x, typeof r === "string" ? bare(r) : r, s); }],
  ["a German sentence is cut at every word inside Arabic", (w) => { const f = w.Say; w.Say = (p: Any) => f({ ...p, tc: { ...p.tc, script: "[\\p{Script=Latin}]" } }); }],
];
let blind = 0;
for (const [name, plant] of PLANTS) { const w = world(); plant(w); if (!check(w).length) { blind++; console.log(`BLIND ${name}`); } }
console.log(blind ? `WORD LANGUAGES --red: FAIL, ${blind} not caught` : `WORD LANGUAGES --red: all ${PLANTS.length} planted faults caught`);
process.exit(blind ? 1 : 0);
