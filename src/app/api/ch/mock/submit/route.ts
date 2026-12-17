// RR-447 · timed mock marking. PAID ONLY, like every AlmiSwiss mock (the mock is never part of the free 48 hours).
//
// The browser posts { exam, pair, seed, responses: { itemId: response } } ONCE, at Finish. The sitting is drawn again
// from (exam, pair, seed) (lib/ch/mocks.ts), its objective tasks are marked here against the server-held keys, and only
// then does the reply carry the review material: right answers, listening transcripts and model answers. Writing and
// speaking answers are NOT marked here: the runner sends each one to the existing AI grader (/api/ch/grade), with its
// existing limits.
//
// The old untimed mock posted each item here and was answered with points only; it is retired. A body without a known
// exam or pair is a 404 with no answer in it.
//
// One SwissAttempt per objective task is saved (best-effort: a database failure never costs the learner the result, but
// it is LOGGED as a clear server error, never swallowed).
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPaidAccess } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";
import { gradeMockSitting, mockFormBySlug } from "@/lib/ch/mocks";
import { isPairSlug } from "@/lib/ch/mock-shared";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Not authenticated" }, { status: 401 });
  if (!hasPaidAccess(user)) {
    return NextResponse.json({ ok: false, error: "The timed mock is part of the $12/month plan.", upgradeUrl: "/pricing" }, { status: 402 });
  }

  let body: { exam?: unknown; pair?: unknown; seed?: unknown; responses?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  }
  const form = mockFormBySlug(String(body.exam ?? ""));
  const pair = String(body.pair ?? "");
  const seed = Number(body.seed);
  if (!form || !isPairSlug(pair) || !form.pairs.includes(pair) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return NextResponse.json({ ok: false, error: "Unknown mock" }, { status: 404 });
  }
  const responses = body.responses && typeof body.responses === "object" ? (body.responses as Record<string, unknown>) : {};
  const { marks, reveal } = gradeMockSitting(form, pair, seed, responses);

  if (marks.length) {
    try {
      await prisma.swissAttempt.createMany({
        data: marks.map((m) => ({
          userId: user.id,
          itemId: m.itemId,
          status: "SCORED" as const,
          response: (responses[m.itemId] ?? { unanswered: true }) as object,
          points: m.points,
          maxPoints: m.max,
          readiness: m.max > 0 && m.points === m.max ? "CLEAR" : "BELOW",
          submittedAt: new Date(),
        })),
      });
    } catch (e) {
      console.error("[ch/mock/submit] SwissAttempt insert FAILED: the learner's history did not save", e instanceof Error ? e.message : String(e));
    }
  }
  return NextResponse.json({ ok: true, marks, reveal });
}
