// AI grading for the gated productive skills (Writing / Speaking). Sends the task
// + the learner's written answer to Sonnet and returns an HONEST practice
// readiness band (CLEAR / BORDERLINE / BELOW) with constructive, level-aware
// feedback against the exam's own criteria — never an official result from
// a fide test centre, a canton, or SEM.
//
// Graceful degradation: if ANTHROPIC_API_KEY is not yet provisioned the route
// returns { ok: true, available: false } (HTTP 200) so the client falls back to
// the honest self-rating flow instead of surfacing a 500.

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { aiGate } from "@/lib/billing/free-access";
import { aiFeatureFor, countAiScored } from "@/lib/ch/free-ai-used";
import { prisma } from "@/lib/prisma";
import { getAnthropicClient, recordCost } from "@/lib/ai/anthropic-client";
import { MODELS } from "@/lib/ai/models";
import { getItemById } from "@/lib/ch/items";
import { MIN_GRADE_CHARS, gradableLength } from "@/lib/ch/word-count";
import { modelAnswerOf } from "@/lib/ch/client-item";
// ONE prompt assembly, shared with scripts/items/productive-metered.mts. A harness
// that rebuilt this would be proving a grader that does not ship.
import { buildGradePrompt, parseFeedback } from "@/lib/ch/productive-prompt";
import type { AiFeedback } from "@/lib/ch/productive-prompt";

export const runtime = "nodejs";
export const maxDuration = 60;

/** EVERYTHING THE CLIENT MAY SAY. Two fields: which task, and what the learner wrote.
 *
 *  This interface used to carry exam, skill, taskType, cefr, title, prompt AND criteria,
 *  and the route graded against all of them. That made the browser the authority on the
 *  standard it was being judged by: a caller could send a B1 Leserbrief with
 *  `cefr: "A1"` and a rewritten criteria list, and the model would faithfully return a
 *  CLEAR band against the easier standard. Nothing in the response would look wrong —
 *  the feedback would be fluent, specific and confidently addressed to the level it had
 *  been handed. That is the failure mode that matters here: not a crash, a plausible
 *  wrong verdict.
 *
 *  The task now comes from the server-loaded item, keyed by id. The client cannot state
 *  the standard, only the answer. */
interface GradeBody {
  itemId?: string;
  response?: string;
}



function keyAvailable(): boolean {
  const k = process.env.ANTHROPIC_API_KEY;
  return !!k && k.length >= 20 && k !== "TODO_FOUNDER_PROVIDES";
}

// Defensive JSON extraction — models occasionally wrap JSON in prose or fences.

export async function POST(req: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "Not authenticated" }, { status: 401 });
  }

  let body: GradeBody;
  try {
    body = (await req.json()) as GradeBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }

  const response = (body.response ?? "").trim();
  if (gradableLength(response) < MIN_GRADE_CHARS) {
    return NextResponse.json(
      { ok: false, error: "Write a fuller answer before requesting feedback." },
      { status: 400 },
    );
  }

  // Key not provisioned yet → tell the client to fall back to self-rating.
  if (!keyAvailable()) {
    return NextResponse.json({ ok: true, available: false });
  }

  // ── SERVER-AUTHORITATIVE: the task is loaded by id, never taken from the body ──
  // getItemById reads the same bundles the runner serves and returns SERVED items only,
  // so a withheld task (active:false) cannot be graded at all — which is correct: a task
  // we have withdrawn must not produce a readiness estimate.
  const itemId = (body.itemId ?? "").trim();
  if (!itemId) {
    return NextResponse.json({ ok: false, error: "Missing itemId" }, { status: 400 });
  }
  const item = getItemById(itemId);
  if (!item) {
    return NextResponse.json({ ok: false, error: "Unknown item" }, { status: 404 });
  }

  // RR-397: paid users as before (owner + comp bypass live inside hasPaidAccess); a free account (48 hours, no card) gets ONE
  // AI-scored Writing and ONE AI-scored Speaking, within today's free-AI budget. The kind comes from the SERVER-loaded item.
  // "Used" = the AI scorings this account already RECEIVED, read from the cost ledger (a success row is written only after the
  // model answered). RR-399: the ledger count stays (it is correct and simple); the real guard against two requests at once is the
  // atomic FreeAiUse claim inside aiGate().
  const kind = item.skill === "SPEAKING" ? "SPEAKING" : "WRITING";
  const feature = aiFeatureFor(kind);
  const gate = await aiGate(user, kind, () => countAiScored(user.id, kind));
  if (!gate.ok) return NextResponse.json(gate.body, { status: gate.status });

  // ONE assembly, in src/lib/ch/productive-prompt.ts, imported by BOTH this route and
  // the metered harness. It used to be inline here; a harness that rebuilt it would be
  // proving a grader that does not ship — the two copies would agree on the day they
  // were written and drift silently afterwards, and the harness would keep reporting
  // green about a prompt nobody serves. Level, criteria, task text and examiner
  // language all derive from the SERVER-LOADED item inside that builder.
  const { system, user: userMsg } = buildGradePrompt(item, response);

  let feedback: AiFeedback | null = null;
  try {
    const client = getAnthropicClient();
    const msg = await client.messages.create({
      model: MODELS.SONNET,
      max_tokens: 700,
      temperature: 0.2,
      system,
      messages: [{ role: "user", content: userMsg }],
    });

    await recordCost({
      userId: user.id,
      feature, // RR-397: per kind (writing / speaking), so the free 1-of-each rule can count it
      model: MODELS.SONNET,
      usage: {
        inputTokens: msg.usage.input_tokens,
        outputTokens: msg.usage.output_tokens,
      },
      success: true,
    });

    const text = msg.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
    feedback = parseFeedback(text);
  } catch (e) {
    await recordCost({
      userId: user.id,
      feature, // RR-397: per kind (writing / speaking), so the free 1-of-each rule can count it
      model: MODELS.SONNET,
      usage: { inputTokens: 0, outputTokens: 0 },
      success: false,
      errorMessage: e instanceof Error ? e.message : String(e),
    });
    // RR-399 A3: the learner received nothing, so the free use is given back.
    await gate.release();
    // Fall back to self-rating rather than 500 on a transient model error.
    return NextResponse.json({ ok: true, available: false });
  }

  if (!feedback) {
    await gate.release(); // RR-399 A3: no usable feedback, so the free use is given back
    return NextResponse.json({ ok: true, available: false });
  }

  // Persistence (RR-399 A1: SwissAttempt.itemId is a plain string now, so this write saves). Uses the VALIDATED id, not the raw body field: by this
  // point itemId has resolved to a real served item, so the attempt row cannot record
  // an id the bank does not have.
  {
    try {
      await prisma.swissAttempt.create({
        data: {
          userId: user.id,
          itemId,
          status: "EVALUATED",
          response: { text: response } as object,
          aiFeedback: feedback as unknown as object,
          readiness: feedback.band,
          submittedAt: new Date(),
        },
      });
    } catch (e) {
      // RR-399 A1: the learner still gets the feedback if the database fails, but the failure is logged loudly, never swallowed.
      console.error("[ch/grade] SwissAttempt insert FAILED: the learner's history did not save", e);
    }
  }

  // RR-447b · the model answer is part of the reply to a SUBMITTED answer, never of the page that serves the task.
  return NextResponse.json({ ok: true, available: true, ...feedback, modelAnswer: modelAnswerOf(item) });
}
