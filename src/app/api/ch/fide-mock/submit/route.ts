// RR-485 · marks a full fide-style mock. PAID ONLY, like every AlmiSwiss mock.
//
// The browser posts { form, answers } ONCE, at the end. The closed tasks are marked here against server-held keys, and only
// then does the reply carry the review material (right answers, reasons, transcripts, captions, model answers). Speaking,
// free writing and the typed listening answers are not marked here: the runner sends each one to the existing AI grader
// (/api/ch/grade), which loads the task by id.
//
// One SwissAttempt per marked task is saved (best-effort: a database failure never costs the learner the result, but it is
// logged as an error, never swallowed).
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { hasPaidAccess } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";
import { fideMockBySlug, gradeFideMock } from "@/lib/ch/fide-mocks";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<NextResponse> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Not authenticated" }, { status: 401 });
  if (!hasPaidAccess(user)) {
    return NextResponse.json({ ok: false, error: "The full mock exams are part of the $15/month plan.", upgradeUrl: "/pricing" }, { status: 402 });
  }
  const body = (await req.json().catch(() => null)) as { form?: unknown; answers?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ ok: false, error: "Invalid body" }, { status: 400 });
  const mock = fideMockBySlug(String(body.form ?? ""));
  if (!mock) return NextResponse.json({ ok: false, error: "Unknown mock" }, { status: 404 });

  const answers: Record<string, string> = {};
  if (body.answers && typeof body.answers === "object" && !Array.isArray(body.answers))
    for (const [k, v] of Object.entries(body.answers).slice(0, 400)) if (typeof v === "string") answers[k] = v.slice(0, 6000);

  const { marks, reveal } = gradeFideMock(mock, answers);
  try {
    await prisma.swissAttempt.createMany({
      data: marks.filter((m) => !m.ai).map((m) => ({
        userId: user.id,
        itemId: m.id,
        status: "SCORED" as const,
        response: { mock: mock.slug, answers: Object.fromEntries(Object.entries(answers).filter(([k]) => k === m.id || k.startsWith(`${m.id.split("|")[0]}-`) || k.startsWith(`${m.id.split("|")[0]}|`))) } as object,
        points: m.points,
        maxPoints: m.max,
        readiness: m.points === m.max ? "CLEAR" : m.points * 2 >= m.max ? "BORDERLINE" : "BELOW",
        submittedAt: new Date(),
      })),
    });
  } catch (e) {
    console.error("[ch/fide-mock/submit] SwissAttempt insert FAILED: the learner's history did not save", e instanceof Error ? e.message : String(e));
  }
  return NextResponse.json({ ok: true, marks, reveal });
}
