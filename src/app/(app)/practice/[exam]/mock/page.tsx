// RR-447 · the timed mock for one exam. Server component: authenticated and always behind paid access (the mock is not
// part of the free 48 hours). The learner first chooses the level pair (fide and the C-permit forms: A1–A2 or A2–B1, as
// in the real test; getting started is A1–A2). The page then draws one sitting with a fresh seed (lib/ch/mocks.ts) and
// hands the runner the tasks WITHOUT answer keys, transcripts or model answers.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasPaidAccess } from "@/lib/billing/plans";
import { examBySlug } from "@/lib/ch/registry";
import { runSeed } from "@/lib/ch/items";
import { mockFormOf, mockSitting, toMockClientItem } from "@/lib/ch/mocks";
import { LEVEL_PAIRS, LISTEN_READ_SECONDS, isPairSlug } from "@/lib/ch/mock-shared";
import { MockFormRunner } from "@/components/ch/MockFormRunner";
import { FideMockList } from "@/components/ch/FideMockList";

export default async function MockPage({
  params,
  searchParams,
}: {
  params: Promise<{ exam: string }>;
  searchParams: Promise<{ pair?: string }>;
}) {
  const user = await requireUser();
  const { exam: examSlug } = await params;
  const { pair: pairParam } = await searchParams;

  const exam = examBySlug(examSlug);
  const form = mockFormOf(exam);
  // No mockMinutes = no mock (canton-civic has no national test; the certificate tracks are not modelled). Checked
  // BEFORE the paid gate: this page does not exist for anyone.
  if (!exam || !form) notFound();

  if (!hasPaidAccess(user)) redirect("/account");

  const total = form.parts.reduce((n, p) => n + p.minutes, 0);
  const language = exam.language as "DE" | "FR" | "IT";
  const pair = pairParam && isPairSlug(pairParam) && form.pairs.includes(pairParam) ? pairParam : form.pairs.length === 1 ? form.pairs[0] : null;

  const header = (
    <header>
      <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
        <Link href={`/practice/${exam.slug}`} className="hover:underline">
          {exam.name}
        </Link>{" "}
        · timed mock
      </p>
      <h1 className="mt-1 text-3xl font-semibold text-almi-ink">{exam.name}: {pair ? "short timed mock" : "mock exams"}</h1>
      <p className="mt-2 max-w-2xl text-sm text-almi-text">
        {pair ? "This short mock" : "The short mock"} has four parts: {form.parts.map((p) => p.name[language]).join(", ")}. {total}{" "}minutes of
        practice timing, with a countdown per part (not the real test&apos;s order or minutes). Listening clips play once here; in the fide test you hear them at most twice. Writing and
        speaking are graded by AI (speaking answers are typed and graded as text). At the end you get an estimated level
        per part, never a pass or a fail: a practice estimate, not a fide result.
      </p>
    </header>
  );

  if (!pair) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {header}
        {exam.exam === "FIDE" ? <FideMockList language={exam.language} examSlug={exam.slug} /> : null}
        <div className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6">
          <h2 className="font-semibold text-almi-ink">Short timed mock: choose your level pair</h2>
          <p className="mt-1 text-sm text-almi-text">
            The fide test is taken at a level pair. Choose the one you are aiming for: the tasks come from its two levels.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            {form.pairs.map((p) => (
              <Link
                key={p}
                href={`/practice/${exam.slug}/mock?pair=${p}`}
                className="inline-flex min-h-[44px] items-center rounded-full bg-almi-coral px-6 py-2 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep"
              >
                {LEVEL_PAIRS[p].label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const seed = runSeed(user.id);
  const sitting = mockSitting(form, pair, seed);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {header}
      <MockFormRunner
        examSlug={exam.slug}
        examName={exam.name}
        language={language}
        pair={pair}
        seed={seed}
        parts={form.parts}
        items={sitting.flatMap((s) => s.items.map(toMockClientItem))}
        readSeconds={LISTEN_READ_SECONDS}
      />
    </div>
  );
}
