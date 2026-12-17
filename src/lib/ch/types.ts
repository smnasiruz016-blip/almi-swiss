// AlmiSwiss — shared type contracts for the item bank.
// String-literal unions mirror the Prisma enums (kept in sync by hand) so the
// scoring engine, content pipeline, and UI don't depend on the generated client.
//
// WHAT MAKES SWITZERLAND STRUCTURALLY DIFFERENT from the Nordic siblings this
// product was forked from, and why the shapes below are not a rename of theirs:
//
//  1. THERE IS A LANGUAGE AXIS. The Nordic products this was forked from each have
//     exactly ONE national language, so their registries key on (exam, skill).
//     Switzerland has three relevant national languages — German, French, Italian —
//     and which one you need is decided by your canton, not by you. So every exam
//     here carries a `language`, and the tree is (language × track × exam × skill).
//
//  2. THERE IS NO NATIONAL CIVICS TEST. The product this was forked from models
//     exactly one national society exam — a real one, run by that country's central
//     agency. Switzerland has NO national equivalent: cantons and communes differ,
//     some use a test, some an interview. Modelling a "Swiss civics exam" would
//     fabricate a national test that does not exist. Civic content is therefore
//     CANTON_CIVIC — practice, not an exam, and it must be presented as
//     canton-dependent every time it is rendered. Do not promote it to an exam, and
//     do not invent a canton's questions or format.

// Switzerland's relevant national languages. Romansh is a national language but is
// rarely the language of a naturalisation procedure — deliberately omitted rather
// than modelled with invented content. Italian ships as a fast-follow (spec §8);
// the type carries it from day 1 so nothing has to be re-shaped later.
export type SwissLanguage = "DE" | "FR" | "IT";

// The "Choose a Test" tree is organised by the user's GOAL, not by the exam name.
export type SwissTrack =
  | "CITIZENSHIP" // → fide at the federal minimum: B1 spoken + A2 written
  | "C_PERMIT" // → fide at the permit levels — LOWER than citizenship, and route-dependent
  | "CERTIFICATE" // → telc/Goethe (DE), DELF/TCF (FR), CELI (IT)
  | "GETTING_STARTED" // → A1–A2 general practice
  | "CANTON_CIVIC"; // → canton-dependent local knowledge. NOT a national test.

// Language exams, each bound to a language in the registry.
// fide is the Swiss test (issues a language passport). The certificate exams are
// SEM-recognised alternatives — telc/Goethe for German, DELF/TCF for French,
// CELI for Italian.
export type LanguageExam =
  | "FIDE" // German / French / Italian — the Swiss scenario-based test
  | "TELC_GOETHE" // German only
  | "DELF_TCF" // French only
  | "CELI"; // Italian only

// Canton-dependent local-knowledge practice. NOT a national exam — see note 2 above.
// Named CANTON_CIVIC rather than e.g. "SWISS_CIVICS_TEST" precisely so the name can
// never be read as asserting a national test exists.
export type CivicModule = "CANTON_CIVIC";
export type SwissExam = LanguageExam | CivicModule;

export type LanguageSkill = "READING" | "LISTENING" | "WRITING" | "SPEAKING";
export type SwissSkill = LanguageSkill | "KNOWLEDGE";

export type SwissTaskType =
  | "MCQ_SINGLE"
  | "MATCHING"
  | "CLOZE"
  | "ORDERING"
  | "TRUE_FALSE"
  | "WRITING_PROMPT"
  | "SPEAKING_PROMPT";

export type SwissDifficulty = "FOUNDATION" | "CORE" | "STRETCH";

// The CEFR types and the level-crossing rule live in @smnasiruz016-blip/almi-data,
// re-exported here so every call site in this repo keeps its `@/lib/ch/types` import.
//
// WHY NOT HERE: every language fork ships a COPY of the runner and grader, and all
// seven carried the identical bug this rule fixes. A local copy of the rule would
// freeze on fork day exactly like the family list did — and the next fork
// (AlmiChinese) would inherit the frozen one. See src/cefr.ts in the almi-data repo.
//
// ➜ DO NOT re-add these definitions to this file. A second copy will not throw when
//   it drifts; it will just quietly band learners differently from its siblings.
//
// DIFFICULTY IS NOT A LEVEL. `SwissDifficulty` above is a ladder WITHIN a module
// (FOUNDATION → CORE → STRETCH, relative); `CefrLevel` is an absolute claim about the
// task. They cross: fide-german reading #13 is STRETCH but sits at A2, and every
// listening STRETCH sits at B1 — the goal itself. So the rule keys on level vs goal,
// never on difficulty.
export {
  CEFR_ORDER,
  compareCefr,
  isCefrLevel,
  levelRole,
  splitByLevel,
  levelInstruction,
  type CefrLevel,
  type LevelRole,
  type LevelScored,
  type LevelSplit,
} from "@smnasiruz016-blip/almi-data";
export const OBJECTIVE_TASK_TYPES: SwissTaskType[] = [
  "MCQ_SINGLE",
  "MATCHING",
  "CLOZE",
  "ORDERING",
  "TRUE_FALSE",
];

export const PRODUCTIVE_TASK_TYPES: SwissTaskType[] = ["WRITING_PROMPT", "SPEAKING_PROMPT"];

export function isObjectiveTask(t: SwissTaskType): boolean {
  return OBJECTIVE_TASK_TYPES.includes(t);
}

/** A skill is "free to taste" (auto-graded) vs gated (AI-graded / mock).
 *  Free taste = Reading + Listening + Knowledge (all objective, auto-graded).
 *  Gated = Writing + Speaking (AI-graded) + the full mock. */
export function isFreeSkill(skill: SwissSkill): boolean {
  return skill === "READING" || skill === "LISTENING" || skill === "KNOWLEDGE";
}

/** The languages that currently ship content. Italian is a fast-follow (spec §8):
 *  Rule #7 requires ≥15 tasks per module PER language track, so a language is only
 *  listed here once it actually meets that bar — never to make the tree look full. */
export const SHIPPING_LANGUAGES: SwissLanguage[] = ["DE", "FR"];

export const LANGUAGE_LABEL: Record<SwissLanguage, string> = {
  DE: "German",
  FR: "French",
  IT: "Italian",
};

/** The national language as named in itself — used where we show the learner the
 *  language they will actually be tested in. */
export const LANGUAGE_ENDONYM: Record<SwissLanguage, string> = {
  DE: "Deutsch",
  FR: "Français",
  IT: "Italiano",
};

/** BCP-47 tag for TTS. The recognised tests are set in STANDARD German, not
 *  Swiss-German dialect, so test-format audio uses de-DE rather than de-CH.
 *  Getting a TTS tag wrong is not cosmetic: a sibling product in this lineage
 *  shipped a listening module that read every transcript aloud in the WRONG
 *  language's voice, inherited wholesale from its own ancestor. The label said one
 *  language and the code returned another, and nothing failed. */
export const LANGUAGE_TTS: Record<SwissLanguage, string> = {
  DE: "de-DE",
  FR: "fr-FR",
  IT: "it-IT",
};

// ---- Task payload shapes (validated in items.ts) ----

export interface McqPayload {
  passage?: string;
  transcript?: string;
  /** Rendered clip under public/audio/ch. When present the player plays this FILE and
   *  does not fall back to the device's speech synthesiser — which is the point: a
   *  machine with no German voice silently showed the transcript instead, turning a
   *  listening item into a reading item for that candidate and not for the next one. */
  audioUrl?: string;
  question: string;
  options: string[];
}

export interface MatchingPayload {
  transcript?: string;
  /** See McqPayload.audioUrl. */
  audioUrl?: string;
  passage?: string;
  instructions: string;
  left: string[];
  right: string[];
}

export interface ClozePayload {
  passage: string;
  gaps: { id: number; options: string[] }[];
}

export interface OrderingPayload {
  instructions: string;
  items: string[];
}

export type ObjectiveAnswer =
  | { type: "MCQ_SINGLE"; correctIndex: number }
  | { type: "TRUE_FALSE"; correctIndex: number }
  | { type: "MATCHING"; pairs: [number, number][] }
  | { type: "CLOZE"; correct: { id: number; index: number }[] }
  | { type: "ORDERING"; order: number[] };

export interface ProductivePayload {
  stimulus?: string;
  criteria: string[];
  charBand?: { min: number; max: number };
  minSeconds?: number;
  /** RR-447 · the fide mock-A tasks state their length in words and give preparation time. */
  wordRange?: [number, number];
  prepSeconds?: number;
  /** RR-447 · which fide part a task belongs to ("Schreiben A1–A2", "Parler B1"), shown above the task. */
  part?: string;
  // NOTE: payload.modelAnswer exists in the bundles but is NOT part of this client type: the pages strip it
  // (lib/ch/client-item.ts) and it reaches the browser only after submit (practice) or Finish (mock).
}
