// RR-447b · What a page may send to the browser for one item, and what only a SUBMITTED answer may get back.
//
// payload.modelAnswer is in the bundles (the owner's model answers, one per writing/speaking task). It must not reach the
// browser before the learner has answered: in practice it comes back with the reply to a submitted answer
// (/api/ch/grade or /api/ch/submit), in the mock with the reply to Finish (/api/ch/mock/submit). Every page that hands an
// item to a client component goes through clientPayload(), which strips it. The gate (rr447-mock) checks that no
// served page carries it.
import type { SwissItemSeed } from "./items";

export interface ModelAnswerOut {
  text: string;
  markingPoints?: string[];
}

/** The model answer of a productive task, or null (objective items have none). Server-side only. */
export function modelAnswerOf(item: Pick<SwissItemSeed, "payload">): ModelAnswerOut | null {
  const m = (item.payload as { modelAnswer?: { text?: unknown; markingPoints?: unknown } } | null)?.modelAnswer;
  if (!m || typeof m.text !== "string" || !m.text.trim()) return null;
  return Array.isArray(m.markingPoints) ? { text: m.text, markingPoints: m.markingPoints.map(String) } : { text: m.text };
}

/** The payload a page may send. Practice keeps the listening transcript (shown on request after the clip); the timed
 *  mock sends neither the transcript nor the clip URL inside the payload (the runner plays the clip once, and the
 *  transcript returns after Finish). The model answer is never sent. */
export function clientPayload(item: Pick<SwissItemSeed, "payload">, mode: "practice" | "mock"): unknown {
  const p = item.payload;
  if (!p || typeof p !== "object") return p;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { modelAnswer, ...rest } = p as Record<string, unknown>;
  if (mode === "mock") {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { transcript, audioUrl, ...mockRest } = rest;
    return mockRest;
  }
  return rest;
}
