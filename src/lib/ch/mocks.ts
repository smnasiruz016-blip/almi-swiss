// RR-447 · The timed mocks, server side: which tasks a sitting gets, what the browser may see, and the marking at Finish.
//
// Mocks exist where the registry gives an exam `mockMinutes` (fide, fide for the C permit, getting started; per language).
// A sitting is a pure function of (exam, level pair, seed): the page draws it with a fresh seed, the browser posts the
// seed back at Finish, and this module draws the same tasks again to mark them against the SERVER-held keys. Nothing the
// browser sends can change a key or a level.
//
// - Order and timing: lib/ch/mock-shared.ts (Verstehen, Sprechen, Lesen, Schreiben; practice timing).
// - Level pair: fide and the C-permit forms let the learner choose A1–A2 or A2–B1, as in the real test; getting started
//   is A1–A2. Tasks are drawn from the chosen pair's two levels, half and half where the bank allows. A task with no
//   level (the C-permit bank) can appear in either pair.
// - Writing and speaking tasks are drawn from the WHOLE bank, from tasks that have a model answer (since RR-447b every
//   productive task has one).
// - The browser gets no answer key, no transcript and no model answer before Finish (clientPayload "mock").
import { ALL_EXAMS, examBySlug, type ExamMeta } from "./registry";
import { itemsForSurface, stableItemId, stableShuffle, hashSeed, type SwissItemSeed } from "./items";
import { gradeObjective } from "./grading";
import { isObjectiveTask } from "./types";
import { clientPayload, modelAnswerOf, type ModelAnswerOut } from "./client-item";
import { FIDE_PARTS, STARTER_PARTS, LEVEL_PAIRS, type MockPartMeta, type PairSlug } from "./mock-shared";

export interface MockFormMeta {
  exam: ExamMeta;
  parts: MockPartMeta[];
  /** the pairs the learner may choose; one pair = no choice */
  pairs: PairSlug[];
}

export function mockFormOf(e: ExamMeta | undefined): MockFormMeta | null {
  if (!e || !e.mockMinutes) return null;
  if (e.track === "GETTING_STARTED") return { exam: e, parts: STARTER_PARTS, pairs: ["a1-a2"] };
  return { exam: e, parts: FIDE_PARTS, pairs: ["a1-a2", "a2-b1"] };
}
export const mockFormBySlug = (slug: string) => mockFormOf(examBySlug(slug));
export const MOCK_FORMS: MockFormMeta[] = ALL_EXAMS.map(mockFormOf).filter((f): f is MockFormMeta => !!f);

export interface MockClientItem {
  id: string;
  language: SwissItemSeed["language"];
  exam: SwissItemSeed["exam"];
  skill: SwissItemSeed["skill"];
  taskType: SwissItemSeed["taskType"];
  title: string;
  prompt: string;
  cefr?: string;
  objective: boolean;
  /** the clip, played once by the runner (listening only) */
  audioUrl?: string;
  payload: unknown;
  maxPoints: number;
}

const productiveWithModel = (it: SwissItemSeed) => isObjectiveTask(it.taskType) || modelAnswerOf(it) !== null;

/** The tasks of one part for one sitting: from the pair's two levels (half and half where the bank allows). */
function drawPart(e: ExamMeta, part: MockPartMeta, pair: PairSlug, seed: number): SwissItemSeed[] {
  const { lo, hi } = LEVEL_PAIRS[pair];
  const pool = itemsForSurface(e, part.skill).filter(productiveWithModel);
  const shuffled = stableShuffle(pool, (seed ^ hashSeed(`${e.slug}:${part.skill}:${pair}`)) >>> 0);
  const atLo = shuffled.filter((it) => it.cefr === lo);
  const atHi = shuffled.filter((it) => it.cefr === hi);
  const unlevelled = shuffled.filter((it) => !it.cefr);
  const out: SwissItemSeed[] = [];
  // alternate lower / upper level, then fill from whichever level still has tasks, then from unlevelled tasks
  for (let i = 0; out.length < part.count && (i < atLo.length || i < atHi.length); i++) {
    if (i < atLo.length && out.length < part.count) out.push(atLo[i]);
    if (i < atHi.length && out.length < part.count) out.push(atHi[i]);
  }
  for (const it of unlevelled) if (out.length < part.count) out.push(it);
  return out;
}

export function mockSitting(f: MockFormMeta, pair: PairSlug, seed: number): { part: MockPartMeta; items: SwissItemSeed[] }[] {
  return f.parts.map((part) => ({ part, items: drawPart(f.exam, part, pair, seed) }));
}

export function toMockClientItem(it: SwissItemSeed): MockClientItem {
  const p = it.payload as { audioUrl?: unknown } | null;
  return {
    id: stableItemId(it),
    language: it.language,
    exam: it.exam,
    skill: it.skill,
    taskType: it.taskType,
    title: it.title,
    prompt: it.prompt,
    cefr: it.cefr,
    objective: isObjectiveTask(it.taskType),
    audioUrl: typeof p?.audioUrl === "string" ? p.audioUrl : undefined,
    payload: clientPayload(it, "mock"),
    maxPoints: it.maxPoints,
  };
}

export interface MockMark {
  itemId: string;
  points: number;
  max: number;
  level?: string;
}
export interface MockReveal {
  itemId: string;
  answer?: unknown;
  transcript?: string;
  modelAnswer?: ModelAnswerOut | null;
}

/** Mark a finished sitting against the server-held keys, and return the review material (only now). */
export function gradeMockSitting(f: MockFormMeta, pair: PairSlug, seed: number, responses: Record<string, unknown>) {
  const marks: MockMark[] = [];
  const reveal: MockReveal[] = [];
  for (const { items } of mockSitting(f, pair, seed)) {
    for (const it of items) {
      const id = stableItemId(it);
      if (isObjectiveTask(it.taskType) && it.answer) {
        const g = gradeObjective(it.answer, responses?.[id] ?? null);
        marks.push({ itemId: id, points: g.points, max: g.maxPoints, level: it.cefr });
      }
      const p = it.payload as { transcript?: unknown } | null;
      reveal.push({
        itemId: id,
        answer: it.answer ?? undefined,
        transcript: typeof p?.transcript === "string" ? p.transcript : undefined,
        modelAnswer: modelAnswerOf(it),
      });
    }
  }
  return { marks, reveal };
}
