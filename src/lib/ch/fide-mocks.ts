// RR-485 · The 12 full fide-style mocks (6 German, 6 French). SERVER ONLY: this module holds every key and model answer.
//
// Data: src/data/fide-mocks-2026.json, built word for word from the owner's checked packs
// (scripts/seed/build-fide-mocks.mjs). It is imported, not read from disk, so it is always part of the deployed bundle.
//
//   toClientMock()        what the page may send: no key, reason, evidence, transcript, caption or model answer
//   gradeFideMock()       marks every closed task here, and returns the review material with it
//   fideGradeItemById()   the AI-marked tasks, as items the EXISTING grader (/api/ch/grade) can load by id
//   fideSeedItems()       the same tasks as rows for the item table (create-only apply script)
import raw from "@/data/fide-mocks-2026.json";
import type { SwissItemSeed } from "./items";
import type { CefrLevel } from "./types";
import type { FideLine, FideMark, FideMockClient, FideReveal, FideRoute, FideSkill, ModuleClient, SpeakClient, WrittenClient } from "./fide-shared";

/* ── the pack's shape ───────────────────────────────────────────────────────────────────────────────────────────── */
interface Turn { examiner: string; model_answer: string }
interface SpeakRaw { id: string; level: string; type: SpeakClient["type"]; topic?: string; instruction?: string; role_card?: string; image_briefs_en?: string[]; image_brief_en?: string; turns?: Turn[]; model_answer?: string }
interface ListenRaw { id: string; format: string; item_number_official_style: number; question: string; transcript: { speaker: string; text: string }[]; options?: { label: string; text: string }[]; key: string; also_accept?: string[]; reason_en: string; evidence: string | string[] }
interface GapRaw { id: string; prompt: string; key: string; also_accept?: string[]; reason_en: string; evidence: string }
interface ChoiceRaw { id: string; text: string; options: { label: string; text: string }[]; key: string; reason_en: string; evidence: string }
interface T9Raw { text: string; item: { id: string; summaries: { label: string; text: string }[]; false_summary: string; reason_en: string; evidence: string[] } }
interface TaskRaw {
  id: string; task: string; instruction?: string; announcement?: string; message_frame?: string; text?: string; items?: GapRaw[]; ads?: string[];
  form_fields?: string[]; additions?: string[]; model_answer?: string | Record<string, string>; model_additions?: string[];
  incoming?: string; situation?: string; leitpunkte?: string[]; text_title?: string; parts?: T9Raw[];
  example?: { text: string; statements: { label: string; text: string }[]; answer: string }; texts?: ChoiceRaw[];
}
export interface FideMockRaw {
  id: string; slug: string; language: "DE" | "FR"; route: FideRoute; title: string; setting: string;
  oral: { speaking: { tasks: SpeakRaw[] }; listening: { blocks: { level: string; situation: string; items: ListenRaw[] }[] } };
  written: { modules: { module: string; level: string; weight_pct: number; tasks: TaskRaw[] }[] };
}

export const FIDE_MOCKS = raw as unknown as FideMockRaw[];
export const fideMocksFor = (language: string) => FIDE_MOCKS.filter((m) => m.language === language);
export const fideMockBySlug = (slug: string) => FIDE_MOCKS.find((m) => m.slug === slug);
export const moduleWeights = (m: FideMockRaw) => Object.fromEntries(m.written.modules.map((x) => [x.module, x.weight_pct]));

const audioUrl = (id: string) => `/audio/ch/mocks/${id}.mp3`;
const pictureUrl = (name: string) => `/pictures/ch/${name}.svg`;
export const openBlockId = (m: FideMockRaw, block: number) => `${m.id}-LB${block + 1}`;
const isOpen = (i: ListenRaw) => !i.options?.length;

/** Seconds to answer one turn. Practice guidance: the handbook gives about 15 minutes for the whole conversation. */
const ANSWER_SECONDS: Record<SpeakRaw["type"], number> = { picture_sequence: 90, react_to_person: 20, picture_topic: 100, phone_call: 25, open_questions: 35, discussion: 50 };

/* ── for the page ───────────────────────────────────────────────────────────────────────────────────────────────── */
function taskForClient(t: TaskRaw): WrittenClient {
  return {
    id: t.id,
    task: t.task,
    instruction: t.instruction,
    text: t.announcement ?? t.text ?? t.incoming ?? t.situation,
    frame: t.message_frame,
    ads: t.ads,
    fields: t.form_fields,
    additions: t.additions,
    points: t.leitpunkte,
    gaps: t.items?.map((i) => ({ id: i.id, prompt: i.prompt })),
    example: t.example,
    title: t.text_title,
    choices: t.texts?.map((x) => ({ id: x.id, text: x.text, options: x.options })) ?? t.parts?.map((p) => ({ id: p.item.id, text: p.text, options: p.item.summaries })),
    free: Boolean(t.leitpunkte),
  };
}

export function toClientMock(m: FideMockRaw): FideMockClient {
  const clean = JSON.parse(
    JSON.stringify({
      slug: m.slug,
      language: m.language,
      route: m.route,
      title: m.title,
      setting: m.setting,
      speaking: m.oral.speaking.tasks.map((t): SpeakClient => ({
        id: t.id,
        level: t.level,
        type: t.type,
        topic: t.topic,
        instruction: t.instruction,
        roleCard: t.role_card,
        pictures: (t.image_briefs_en ?? (t.image_brief_en ? [t.image_brief_en] : [])).map((_, i) => pictureUrl(`${t.id}-${i + 1}`)),
        turns: t.turns?.map((_, i) => ({ audio: audioUrl(`${t.id}-E${i + 1}`), seconds: ANSWER_SECONDS[t.type] })) ?? [{ seconds: ANSWER_SECONDS[t.type] }],
      })),
      listening: m.oral.listening.blocks.map((b, n) => ({
        id: openBlockId(m, n),
        level: b.level,
        situation: b.situation,
        items: b.items.map((i) => ({
          id: i.id,
          number: i.item_number_official_style,
          question: i.question,
          audio: audioUrl(i.id),
          options: i.options?.map((o) => ({ label: o.label, picture: pictureUrl(`${i.id}-${o.label}`) })),
        })),
      })),
      written: m.written.modules.map((x): ModuleClient => ({ module: x.module, level: x.level, weight: x.weight_pct, tasks: x.tasks.map(taskForClient) })),
    }),
  );
  return clean as FideMockClient;
}

/* ── marking short answers ──────────────────────────────────────────────────────────────────────────────────────── */
// The real tasks ask for words copied from a text, so the mark looks at the content words and the numbers: capitals,
// accents, punctuation, articles, currency signs and "Uhr"/"h" do not matter, and one slip in a longer word is accepted.
const SMALL = new Set("der die das den dem des ein eine einen einem einer eines le la les l un une des du de d au aux a en et und oder ou in im am um ab bis von vom zum zur zu an auf mit fur pro par pour avec dans sur chf fr franken francs franc uhr h heures heure".split(" "));
const NUMBER: Record<string, string> = Object.fromEntries(
  ["null zero", "", "zwei deux", "drei trois", "vier quatre", "funf cinq", "sechs six", "sieben sept", "acht huit", "neun neuf", "zehn dix", "elf onze", "zwolf douze"].flatMap((s, n) => s.split(" ").filter(Boolean).map((w) => [w, String(n)])),
);
Object.assign(NUMBER, { zwanzig: "20", vingt: "20", dreissig: "30", trente: "30", vierzig: "40", quarante: "40", funfzig: "50", cinquante: "50", hundert: "100", cent: "100" });
const NEGATION = /^(kein\w*|nicht|nie|ohne|ne|n|pas|non|sans|aucune?|jamais|nein)$/;

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/(\d)['’ ](?=\d{3}\b)/g, "$1")
    .replace(/(\d)[.,](00|–|-)(?!\d)/g, "$1 ")
    .replace(/(\d)(\p{L})/gu, "$1 $2")
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((t) => NUMBER[t] ?? t);
}
function oneSlip(a: string, b: string): boolean {
  if (a === b) return true;
  if (/\d/.test(a + b) || Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const ra = a.slice(i), rb = b.slice(i);
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1) || (ra.length > 1 && rb.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

/** 1 = right, 0.5 = partly right (counts only where the handbook gives half marks), 0 = not right. */
// Words of the key that the question already says ("Preis für ein Jahr" → "30 Franken pro Jahr") need not be repeated.
export function matchShort(answer: string, key: string, also: string[] = [], prompt = ""): 0 | 0.5 | 1 {
  const given = tokens(answer);
  if (!given.length) return 0;
  const content = (xs: string[]) => { const c = xs.filter((t) => !SMALL.has(t)); return c.length ? c : xs; };
  const asked = new Set(tokens(prompt).filter((t) => !/\d/.test(t)));
  let best: 0 | 0.5 | 1 = 0;
  for (const k of [key, ...also]) {
    const full = content(tokens(k)), got = content(given);
    const rest = full.filter((t) => !asked.has(t)), want = rest.length ? rest : full;
    const hit = want.filter((w) => got.some((g) => oneSlip(g, w)));
    const extra = got.filter((g) => !full.some((w) => oneSlip(g, w)));
    if (got.some((g) => NEGATION.test(g)) !== want.some((w) => NEGATION.test(w))) continue;
    const all = hit.length === want.length;
    // a copied sentence is not an answer, and neither is a second, different number
    if (all && extra.length <= 5 && !extra.some((e) => /\d/.test(e))) return 1;
    if ((all && extra.length <= 12) || (hit.length * 2 >= want.length && hit.length > 0)) best = 0.5;
  }
  return best;
}
const filled = (s: string | undefined) => /[\p{L}\p{N}]/u.test(s ?? "");

/* ── marking a whole mock ───────────────────────────────────────────────────────────────────────────────────────── */
// Points per task as in the handbook: T1 4×2 · T2 5×1 · T3 5×1 · T4 5×1 + 3×2 · T5, T7 5×1 · T6, T8 14 · T9 2×3 · T10 9 ·
// T11 4×2 · T12 17. The free texts (T6, T8, T10, T12) and the three sentences of T4 are marked from the AI band.
const FREE_POINTS: Record<string, number> = { T6: 14, T8: 14, T10: 9, T12: 17 };
const GAP_POINTS: Record<string, number> = { T1: 2, T3: 1, T5: 1, T7: 1 };

/** answers: item id → letter or words; `${task id}|${n}` → form field or addition; task id → free text. */
export function gradeFideMock(m: FideMockRaw, answers: Record<string, string>): { marks: FideMark[]; reveal: FideReveal } {
  const marks: FideMark[] = [];
  const reveal: FideReveal = { lines: [], transcripts: {}, captions: {}, models: {} };
  const line = (l: FideLine) => reveal.lines.push(l);

  for (const t of m.oral.speaking.tasks) {
    marks.push({ id: t.id, unit: "speaking", skill: "SPEAKING", points: 0, max: 1, ai: true });
    reveal.models[t.id] = t.turns?.map((u, i) => ({ examiner: u.examiner, text: u.model_answer, audio: audioUrl(`${t.id}-M${i + 1}`) })) ?? [{ text: t.model_answer ?? "", audio: audioUrl(`${t.id}-M1`) }];
  }
  m.oral.listening.blocks.forEach((b, n) => {
    if (b.items.some(isOpen)) marks.push({ id: openBlockId(m, n), unit: "listening", skill: "LISTENING", points: 0, max: b.items.filter(isOpen).length, ai: true });
    for (const i of b.items) {
      reveal.transcripts[i.id] = i.transcript.map((x) => `${x.speaker}: ${x.text}`).join("\n");
      const evidence = Array.isArray(i.evidence) ? i.evidence.join(" … ") : i.evidence;
      if (isOpen(i)) { line({ id: i.id, right: i.key, reason: i.reason_en, evidence }); continue; }
      reveal.captions[i.id] = Object.fromEntries(i.options!.map((o) => [o.label, o.text]));
      const ok = answers[i.id] === i.key;
      marks.push({ id: i.id, unit: "listening", skill: "LISTENING", points: ok ? 1 : 0, max: 1 });
      line({ id: i.id, right: i.key, reason: i.reason_en, evidence, correct: ok ? "full" : "no" });
    }
  });
  for (const mod of m.written.modules)
    for (const t of mod.tasks) {
      const unit = mod.module;
      if (t.items) {
        const each = GAP_POINTS[t.task] ?? 1, halves = t.task === "T1" || t.task === "T3";
        let got = 0;
        for (const i of t.items) {
          const s = matchShort(answers[i.id] ?? "", i.key, i.also_accept, i.prompt);
          const mark = s === 0.5 && !halves ? 0 : s;
          got += mark * each;
          line({ id: i.id, right: i.key, reason: i.reason_en, evidence: i.evidence, correct: mark === 1 ? "full" : mark ? "half" : "no" });
        }
        marks.push({ id: t.id, unit, skill: "READING", points: got, max: t.items.length * each });
      }
      if (t.form_fields) {
        marks.push({ id: `${t.id}|form`, unit, skill: "WRITING", points: t.form_fields.filter((_, k) => filled(answers[`${t.id}|${k}`])).length, max: t.form_fields.length });
        if (t.additions) marks.push({ id: t.id, unit, skill: "WRITING", points: 0, max: t.additions.length * 2, ai: true });
        const fields = t.model_answer as Record<string, string>;
        reveal.models[t.id] = [{ text: [...t.form_fields.map((f) => `${f}: ${fields[f] ?? ""}`), ...(t.model_additions ?? [])].join("\n") }];
      }
      if (t.leitpunkte) {
        marks.push({ id: t.id, unit, skill: "WRITING", points: 0, max: FREE_POINTS[t.task], ai: true });
        reveal.models[t.id] = [{ text: String(t.model_answer) }];
      }
      const choices = t.texts?.map((x) => ({ id: x.id, right: x.key, reason: x.reason_en, evidence: x.evidence })) ?? t.parts?.map((p) => ({ id: p.item.id, right: p.item.false_summary, reason: p.item.reason_en, evidence: p.item.evidence.join(" … ") }));
      if (choices) {
        const each = t.task === "T9" ? 3 : 2;
        for (const c of choices) line({ ...c, correct: answers[c.id] === c.right ? "full" : "no" });
        marks.push({ id: t.id, unit, skill: "READING", points: choices.filter((c) => answers[c.id] === c.right).length * each, max: choices.length * each });
      }
    }
  return { marks, reveal };
}

/* ── the AI-marked tasks as items ───────────────────────────────────────────────────────────────────────────────── */
const list = (xs: string[]) => xs.map((x, i) => `${i + 1}) ${x}`).join("\n");
const SPEAK_CRITERIA = [
  "Answers what was asked or shown, in a way the listener understands",
  "Keeps the conversation going with words that fit the situation and the person",
  "Uses enough everyday vocabulary and simple connected sentences for the level",
  "Small grammar mistakes are fine as long as the meaning is clear",
];

function base(m: FideMockRaw, id: string, skill: FideSkill, level: string, title: string, prompt: string, criteria: string[], model: string): SwissItemSeed {
  return {
    language: m.language,
    track: "CITIZENSHIP",
    exam: "FIDE",
    skill,
    taskType: skill === "SPEAKING" || skill === "LISTENING" ? "SPEAKING_PROMPT" : "WRITING_PROMPT",
    difficulty: "CORE",
    cefr: (level === "A2-B1" ? "B1" : level) as CefrLevel,
    title: `${id} · ${title}`,
    prompt,
    payload: { mock: m.slug, criteria, modelAnswer: { text: model } },
    answer: null,
    maxPoints: 0,
  };
}

function aiItems(m: FideMockRaw): [string, SwissItemSeed][] {
  const out: [string, SwissItemSeed][] = [];
  for (const t of m.oral.speaking.tasks) {
    const shown = t.image_briefs_en ?? (t.image_brief_en ? [t.image_brief_en] : []);
    const prompt = [
      t.instruction, t.role_card, t.topic && !t.instruction ? `Topic: ${t.topic}` : "",
      shown.length ? `The learner sees (description for you, in English): ${shown.join(" / ")}` : "",
      t.turns ? `The other person says, one line at a time; the learner's answers are numbered the same way:\n${list(t.turns.map((u) => u.examiner))}` : "",
    ].filter(Boolean).join("\n");
    out.push([t.id, base(m, t.id, "SPEAKING", t.level, t.topic ?? t.type.replace(/_/g, " "), prompt, SPEAK_CRITERIA, t.turns ? list(t.turns.map((u) => u.model_answer)) : t.model_answer ?? "")]);
  }
  m.oral.listening.blocks.forEach((b, n) => {
    const open = b.items.filter(isOpen);
    if (!open.length) return;
    const id = openBlockId(m, n);
    out.push([id, base(m, id, "LISTENING", b.level, b.situation,
      `The learner heard ${open.length} short recordings and answered one question about each, numbered. Judge ONLY whether each answer shows they understood; ignore language mistakes. CLEAR = all answers right in meaning, BORDERLINE = about half right, BELOW = fewer.\n${open.map((i, k) => `${k + 1}) Heard: ${i.transcript.map((x) => x.text).join(" ")}\nQuestion: ${i.question}`).join("\n")}`,
      open.map((i, k) => `${k + 1}) means the same as: ${[i.key, ...(i.also_accept ?? [])].join(" / ")}`), list(open.map((i) => i.key)))]);
  });
  for (const mod of m.written.modules)
    for (const t of mod.tasks) {
      if (t.additions)
        out.push([t.id, base(m, t.id, "WRITING", mod.level, "form: three sentences", `${t.instruction}\nThe learner writes one sentence for each point:\n${list(t.additions)}`, ["One understandable sentence for each of the three points", "Each sentence gives the information asked for", "Small mistakes are fine if the meaning is clear"], list(t.model_additions ?? []))]);
      if (t.leitpunkte)
        out.push([t.id, base(m, t.id, "WRITING", mod.level, t.incoming ? "answer to a message" : "letter", `${t.incoming ? `The learner answers this message:\n${t.incoming}` : t.situation}\nPoints to cover:\n${list(t.leitpunkte)}`, [...t.leitpunkte, "Greeting and closing that fit the reader", "Clear, connected sentences at the level"], String(t.model_answer))]);
    }
  return out;
}
const AI_ITEMS = new Map(FIDE_MOCKS.flatMap(aiItems));
export const fideGradeItemById = (id: string): SwissItemSeed | undefined => AI_ITEMS.get(id);
export const fideAiIds = () => [...AI_ITEMS.keys()];

/** Every task once, as a row for the item table: AI-marked tasks, picture questions, and the closed written tasks. */
export function fideSeedItems(): SwissItemSeed[] {
  const rows = [...AI_ITEMS.values()];
  for (const m of FIDE_MOCKS) {
    m.oral.listening.blocks.forEach((b) => {
      for (const i of b.items.filter((x) => !isOpen(x)))
        rows.push({
          ...base(m, i.id, "LISTENING", b.level, b.situation, i.question, [], ""),
          taskType: "MCQ_SINGLE",
          payload: { mock: m.slug, situation: b.situation, question: i.question, options: i.options!.map((o) => o.text), audioUrl: audioUrl(i.id), transcript: i.transcript, explanation: i.reason_en, evidence: i.evidence },
          answer: { type: "MCQ_SINGLE", correctIndex: i.options!.findIndex((o) => o.label === i.key) },
          maxPoints: 1,
        });
    });
    for (const mod of m.written.modules)
      for (const t of mod.tasks) {
        if (AI_ITEMS.has(t.id)) continue;
        const marks = gradeFideMock(m, {}).marks.filter((x) => x.id === t.id || x.id === `${t.id}|form`);
        rows.push({
          ...base(m, t.id, t.form_fields ? "WRITING" : "READING", mod.level, t.task, t.instruction ?? t.text_title ?? "", [], ""),
          taskType: t.form_fields ? "WRITING_PROMPT" : t.texts || t.parts ? "MCQ_SINGLE" : "CLOZE",
          payload: { mock: m.slug, ...t },
          maxPoints: marks.reduce((n, x) => n + x.max, 0),
        });
      }
  }
  return rows;
}
