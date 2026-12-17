// Shared client-side item shapes handed from the runner pages to the practice
// components. Payloads stay `unknown` and are narrowed by taskType at render.

import type {
  SwissExam,
  SwissLanguage,
  SwissSkill,
  SwissTaskType,
  CefrLevel,
  ObjectiveAnswer,
} from "@/lib/ch/types";

export interface RunnerItem {
  /** Stable server id (hash of language|track|exam|skill|title). Posted back so the
   *  server re-loads the item and grades against its OWN key — the answer never ships. */
  id: string;
  /** Which national language this item is set in. Required: the runner cannot pick a
   *  clip, or label a skill, without it — and guessing is the is-IS bug.  hygiene-allow
   */
  language: SwissLanguage;
  title: string;
  prompt: string;
  exam: SwissExam;
  skill: SwissSkill;
  taskType: SwissTaskType;
  /** The task's own CEFR level. Carried all the way to the runner and the AI grader:
   *  the grader used to be told the EXAM's `cefr` label ("A1–B1"), a three-level range
   *  that no single task sits at, so an A2 email could be judged at B1 and a B1 letter
   *  passed at A1. A task is judged at ITS level or not at all. */
  cefr?: CefrLevel;
  payload: unknown;
  maxPoints: number;
}

export type ProductiveItem = Omit<RunnerItem, "maxPoints">;

export interface SubmitResult {
  ok: boolean;
  points: number;
  maxPoints: number;
  correct: boolean;
  /** The correct answer, returned by the server ONLY on the practice path (for the
   *  post-submit reveal). The mock path leaves this undefined — no key. */
  answer?: ObjectiveAnswer | null;
  /** RR-447b · a productive task's model answer, returned by the practice route after the attempt is saved. */
  modelAnswer?: ModelAnswer | null;
}

/** POST a graded/echoed attempt to the submit API. DB-optional, never throws. The
 *  practice route returns the correct answer (objective) or the model answer (productive)
 *  AFTER the attempt is saved. The timed mock does not use this: it posts the whole
 *  sitting once, at Finish (/api/ch/mock/submit). */
export async function submitAttempt(
  body: unknown,
  endpoint: "/api/ch/submit" = "/api/ch/submit",
): Promise<SubmitResult | null> {
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as SubmitResult;
  } catch {
    return null;
  }
}

export type ProductiveBand = "CLEAR" | "BORDERLINE" | "BELOW";

/** RR-447b · a task's model answer, sent by the server only AFTER the learner has submitted (practice) or finished
 *  (mock). The page that serves the task never carries it. */
export interface ModelAnswer {
  text: string;
  markingPoints?: string[];
}

export interface AiFeedback {
  band: ProductiveBand;
  summary: string;
  strengths: string[];
  improvements: string[];
}

export type GradeOutcome =
  | { status: "graded"; feedback: AiFeedback; modelAnswer?: ModelAnswer | null }
  | { status: "unavailable" } // key not provisioned / model hiccup → self-rate
  | { status: "error"; message: string };

/**
 * Request honest AI feedback on a productive answer. Returns "unavailable" (not an error) when the key isn't provisioned
 * yet, so the caller falls back to the self-rating flow. Never throws.
 *
 * RR-447 · posts ONLY { itemId, response }. The route loads the task, its level and its criteria on the server by id; it
 * has refused any request without an itemId since the grader was made server-authoritative, and this helper still
 * posted exam/skill/title/criteria with NO itemId, so every "Get AI feedback" press came back 400 "Missing itemId".
 */
export async function gradeProductive(body: { itemId: string; response: string }): Promise<GradeOutcome> {
  try {
    const res = await fetch("/api/ch/grade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId: body.itemId, response: body.response }),
    });
    const data = (await res.json().catch(() => null)) as
      | ({ ok?: boolean; available?: boolean; error?: string; modelAnswer?: ModelAnswer | null } & Partial<AiFeedback>)
      | null;
    if (!res.ok || !data) {
      return { status: "error", message: data?.error ?? "Could not get feedback right now." };
    }
    if (data.available === false || !data.band) return { status: "unavailable" };
    return {
      status: "graded",
      feedback: {
        band: data.band,
        summary: data.summary ?? "",
        strengths: data.strengths ?? [],
        improvements: data.improvements ?? [],
      },
      modelAnswer: data.modelAnswer ?? null,
    };
  } catch {
    return { status: "unavailable" };
  }
}
