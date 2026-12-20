// RR-485 · The full fide-style mocks: what both the server and the browser need. No keys, no item bank, no fs.
//
// Source of every structure and threshold below: fide Test Handbook, May 2026 (pp. 30, 40–41),
// https://fide-info.ch/doc/3151/fide_Test_Handbuch_D.pdf, read 18 Dec 2026.
//   oral    = speaking (two thirds) + listening (one third); about 15 + 15 minutes; each recording at most twice
//   written = three modules with fixed weights; 60 minutes for all of them
//   result  = ONE oral level and ONE written level, A1 to B1. Never four levels, never pass or fail.
import { BAND_SHARE } from "./mock-shared";

export type FideRoute = "A1-A2" | "A2-B1";
export const PART_MINUTES = { speaking: 15, listening: 15, written: 60 } as const;
export const HANDBOOK_URL = "https://fide-info.ch/doc/3151/fide_Test_Handbuch_D.pdf";

/** Per cent needed for each level, per route (handbook). */
export const THRESHOLDS: Record<FideRoute, { oral: [string, number][]; written: [string, number][]; below: string }> = {
  "A1-A2": { oral: [["A2", 65], ["A1", 26]], written: [["A2", 76], ["A1", 39]], below: "below A1" },
  "A2-B1": { oral: [["B1", 79], ["A2", 43]], written: [["B1", 73], ["A2", 39]], below: "below A2" },
};

export function levelFor(route: FideRoute, side: "oral" | "written", pct: number): string {
  for (const [level, min] of THRESHOLDS[route][side]) if (pct >= min) return level;
  return THRESHOLDS[route].below;
}

/** A per-skill study band. This line is AlmiSwiss's own; fide gives no result per skill. */
export const skillBand = (share: number) => (share >= 0.7 ? "Clear" : share >= 0.5 ? "Borderline" : "Not yet");

/* ── what the page receives ─────────────────────────────────────────────────────────────────────────────────────── */
export interface SpeakClient {
  id: string;
  level: string;
  type: "picture_sequence" | "react_to_person" | "picture_topic" | "phone_call" | "open_questions" | "discussion";
  topic?: string;
  instruction?: string;
  roleCard?: string;
  pictures: string[];
  /** one answer per turn; audio is absent where the examiner only shows pictures */
  turns: { audio?: string; seconds: number }[];
}
export interface ListenClient { id: string; number: number; question: string; audio: string; options?: { label: string; picture: string }[] }
export interface ListenBlockClient { id: string; level: string; situation: string; items: ListenClient[] }
export interface WrittenClient {
  id: string;
  task: string; // "T1" … "T12"
  instruction?: string;
  text?: string; // announcement, text to read, incoming message or situation
  frame?: string;
  ads?: string[];
  fields?: string[];
  additions?: string[];
  points?: string[]; // Leitpunkte
  gaps?: { id: string; prompt: string }[];
  example?: { text: string; statements: { label: string; text: string }[]; answer: string };
  choices?: { id: string; text: string; options: { label: string; text: string }[] }[];
  title?: string;
  free?: boolean; // ends in a free text
}
export interface ModuleClient { module: string; level: string; weight: number; tasks: WrittenClient[] }
export interface FideMockClient {
  slug: string;
  language: "DE" | "FR";
  route: FideRoute;
  title: string;
  setting: string;
  speaking: SpeakClient[];
  listening: ListenBlockClient[];
  written: ModuleClient[];
}

/* ── marks ──────────────────────────────────────────────────────────────────────────────────────────────────────── */
export type FideSkill = "LISTENING" | "READING" | "WRITING" | "SPEAKING";
/** One marked piece. `unit` is the listening part, a module, or the speaking part; `ai` marks wait for the AI band. */
export interface FideMark { id: string; unit: "listening" | "speaking" | string; skill: FideSkill; points: number; max: number; ai?: boolean }
export interface FideLine { id: string; right: string; reason?: string; evidence?: string; correct?: "full" | "half" | "no" }
export interface FideReveal {
  lines: FideLine[];
  transcripts: Record<string, string>;
  captions: Record<string, Record<string, string>>;
  models: Record<string, { text: string; examiner?: string; audio?: string }[]>;
}

/** The whole result, from the marked pieces and the AI bands. Undefined while an AI mark is missing. */
export function fideResult(route: FideRoute, weights: Record<string, number>, marks: FideMark[], bands: Record<string, string | null | undefined>) {
  const share = (ms: FideMark[]): number | undefined => {
    let p = 0, m = 0;
    for (const x of ms) {
      if (x.ai) {
        const b = bands[x.id];
        if (!b) return undefined;
        p += (BAND_SHARE[b] ?? 0) * x.max;
      } else p += x.points;
      m += x.max;
    }
    return m ? p / m : undefined;
  };
  const speaking = share(marks.filter((m) => m.unit === "speaking"));
  const listening = share(marks.filter((m) => m.unit === "listening"));
  const oralPct = speaking === undefined || listening === undefined ? undefined : Math.round(((speaking * 2 + listening) / 3) * 1000) / 10;
  let writtenPct: number | undefined = 0;
  for (const [mod, w] of Object.entries(weights)) {
    const s = share(marks.filter((m) => m.unit === mod));
    if (s === undefined) { writtenPct = undefined; break; }
    writtenPct += s * w;
  }
  if (writtenPct !== undefined) writtenPct = Math.round(writtenPct * 10) / 10;
  return {
    oral: oralPct === undefined ? undefined : { pct: oralPct, level: levelFor(route, "oral", oralPct) },
    written: writtenPct === undefined ? undefined : { pct: writtenPct, level: levelFor(route, "written", writtenPct) },
    skills: Object.fromEntries((["SPEAKING", "LISTENING", "READING", "WRITING"] as const).map((s) => [s, share(marks.filter((m) => m.skill === s))])) as Record<FideSkill, number | undefined>,
  };
}

export const FIDE_ESTIMATE_NOTE =
  "How this is worked out: the oral level is two thirds speaking and one third listening, the written level uses the module weights, and both are read against the percentages in the fide Test Handbook (May 2026). The marks for speaking and free writing come from AI feedback (Clear counts in full, Borderline half), not from fide examiners, so this is an estimate and not a fide result.";
