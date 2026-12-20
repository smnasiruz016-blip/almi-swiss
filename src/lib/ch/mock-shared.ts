// RR-447 · The timed mock's rules that both the server and the browser need: the level pairs, the parts and their
// practice timing, and how a part's result becomes an ESTIMATED LEVEL. No fs, no item bank: safe in a client component.
//
// The real fide test is taken at a level pair: the candidate sits either the A1–A2 or the A2–B1 version, and the result
// is one oral and one written level (A1, A2 or B1), never a mark out of 100 and never pass or fail. This mock follows that: the learner
// chooses the pair, and each part ends with "Estimated level: A2" (or "below A1"), worded as an AlmiSwiss practice
// estimate, never as a result.
export type MockLevel = "A1" | "A2" | "B1";
export type PairSlug = "a1-a2" | "a2-b1";
export const LEVEL_PAIRS: Record<PairSlug, { lo: MockLevel; hi: MockLevel; label: string }> = {
  "a1-a2": { lo: "A1", hi: "A2", label: "A1–A2" },
  "a2-b1": { lo: "A2", hi: "B1", label: "A2–B1" },
};
export const isPairSlug = (s: string): s is PairSlug => s === "a1-a2" || s === "a2-b1";

export type MockSkill = "LISTENING" | "SPEAKING" | "READING" | "WRITING";
export interface MockPartMeta {
  skill: MockSkill;
  /** the part's name in the language of the test */
  name: { DE: string; FR: string; IT: string };
  minutes: number;
  count: number;
}

/** fide order: Sprechen und Verstehen first (listening, then speaking), then Lesen und Schreiben. Practice timing. */
export const FIDE_PARTS: MockPartMeta[] = [
  { skill: "LISTENING", name: { DE: "Verstehen", FR: "Comprendre", IT: "Capire" }, minutes: 20, count: 8 },
  { skill: "SPEAKING", name: { DE: "Sprechen", FR: "Parler", IT: "Parlare" }, minutes: 15, count: 3 },
  { skill: "READING", name: { DE: "Lesen", FR: "Lire", IT: "Leggere" }, minutes: 25, count: 8 },
  { skill: "WRITING", name: { DE: "Schreiben", FR: "Écrire", IT: "Scrivere" }, minutes: 30, count: 2 },
];
/** Getting started: the same order, shorter. */
export const STARTER_PARTS: MockPartMeta[] = [
  { skill: "LISTENING", name: { DE: "Verstehen", FR: "Comprendre", IT: "Capire" }, minutes: 15, count: 6 },
  { skill: "SPEAKING", name: { DE: "Sprechen", FR: "Parler", IT: "Parlare" }, minutes: 10, count: 2 },
  { skill: "READING", name: { DE: "Lesen", FR: "Lire", IT: "Leggere" }, minutes: 20, count: 6 },
  { skill: "WRITING", name: { DE: "Schreiben", FR: "Écrire", IT: "Scrivere" }, minutes: 20, count: 2 },
];
/** seconds of reading time before each listening clip plays (once) */
export const LISTEN_READ_SECONDS = 15;

/** One marked task inside a part: its share of the points (0..1) and its level, if it has one. */
export interface TaskShare {
  share: number;
  level?: string;
}

/**
 * The estimated level for ONE part, from the shares of its tasks, against the chosen pair.
 *
 * - When the part holds tasks at BOTH levels of the pair: the upper level needs 60 % on the upper-level tasks and
 *   60 % overall; otherwise the lower level needs 60 % on the lower-level tasks; otherwise "below" the lower level.
 * - When the tasks carry one level or none (the C-permit and getting-started banks are not all levelled): 70 % overall
 *   gives the upper level, 50 % the lower one, otherwise "below" the lower one.
 * - No marked task (for example AI feedback was not available): no estimate.
 *
 * These lines are AlmiSwiss's practice rule for this shorter mock, stated on the page. The fide Test Handbook (May 2026)
 * publishes its own percentages for the real test; the full mocks use them (lib/ch/fide-shared.ts).
 */
export function estimateLevel(pair: PairSlug, tasks: TaskShare[]): { level: string; below: boolean } | null {
  if (!tasks.length) return null;
  const { lo, hi } = LEVEL_PAIRS[pair];
  const mean = (xs: TaskShare[]) => xs.reduce((n, t) => n + t.share, 0) / xs.length;
  const atHi = tasks.filter((t) => t.level === hi);
  const atLo = tasks.filter((t) => t.level === lo);
  const all = mean(tasks);
  if (atHi.length && atLo.length) {
    if (mean(atHi) >= 0.6 && all >= 0.6) return { level: hi, below: false };
    if (mean(atLo) >= 0.6) return { level: lo, below: false };
    return { level: lo, below: true };
  }
  if (all >= 0.7) return { level: hi, below: false };
  if (all >= 0.5) return { level: lo, below: false };
  return { level: lo, below: true };
}

export const levelWords = (e: { level: string; below: boolean } | null) =>
  e ? (e.below ? `below ${e.level}` : e.level) : "no estimate";

/** a productive task's share from the AI band */
export const BAND_SHARE: Record<string, number> = { CLEAR: 1, BORDERLINE: 0.5, BELOW: 0 };

/** RR-449 (owner): the visible label on every estimated level. */
export const ESTIMATE_LABEL = "AlmiWorld estimate — not a fide result";

export const ESTIMATE_RULE =
  "How the estimate works: AlmiSwiss reads each part against the level pair you chose. Where a part has tasks at both levels, the upper level needs 60% on its own tasks and 60% overall, the lower level 60% on its own tasks; otherwise 70% overall gives the upper level and 50% the lower one. Writing and speaking count CLEAR as full marks and BORDERLINE as half. This is our own rule for the shorter mock; fide uses its own percentages for the real test, and our full mocks use those. A practice estimate, not a fide result.";
