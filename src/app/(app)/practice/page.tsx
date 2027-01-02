// Practice hub — "Choose a Test". Four goal-based tracks, all read from TRACKS in
// the registry: Citizenship (fide), C permit (fide at the permit levels),
// Certificate (telc/Goethe · DELF/TCF · CELI), Getting started, and Canton local
// B1–B2). Each card routes to /practice/<slug>. Reading + Listening + the
// Reading, Listening and local-knowledge MCQs are free to taste; Writing, Speaking and the timed mock are
// Pro. Every readout is a per-skill practice readiness band — never an official
// result from a test centre, a canton, or SEM.

import Link from "next/link";
import { requireUser } from "@/lib/auth";
import {
  TRACKS,
  examsByTrack,
  type ExamMeta,
} from "@/lib/ch/registry";
import { CourseLink } from "@/components/CourseLink";

function ExamCard({ exam }: { exam: ExamMeta }) {
  return (
    <Link
      href={`/practice/${exam.slug}`}
      className="flex flex-col rounded-2xl border border-almi-bg-peach bg-almi-paper p-5 shadow-sm transition hover:border-almi-coral"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold text-almi-ink">{exam.name}</h3>
        <span className="rounded-full bg-almi-teal/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-almi-teal">
          {exam.cefr}
        </span>
      </div>
      {exam.lead && (
        <span className="mt-2 inline-flex w-fit rounded-full bg-almi-coral/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-almi-coral-deep">
          Citizenship
        </span>
      )}
      <p className="mt-2 text-sm text-almi-text">{exam.blurb}</p>
      <p className="mt-3 text-sm font-semibold text-almi-coral">Practise →</p>
    </Link>
  );
}

export default async function PracticePage() {
  await requireUser();

  return (
    <div className="space-y-10">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          AlmiSwiss · practice
        </p>
        <h1 className="mt-1 text-3xl font-semibold text-almi-ink">Choose a test</h1>
        <p className="mt-2 max-w-2xl text-sm text-almi-text">
          Start from your goal. Reading, Listening and the local-knowledge questions are auto-marked
          and free to practise. Writing and Speaking are graded with honest AI feedback against
          the level&apos;s criteria (speaking answers are typed and graded as text). Every readout is a per-skill readiness band for practice — never an
          official result.
        </p>
        <div className="mt-5">
          <CourseLink />
        </div>
        <p className="mt-3 text-sm"><Link href="/exams" className="inline-flex min-h-[44px] items-center font-semibold text-almi-ink underline">About each exam</Link></p>
      </header>

      {TRACKS.map((t) => (
        <section key={t.track}>
          <h2 className="text-lg font-semibold text-almi-ink">{t.label}</h2>
          <p className="mt-1 text-sm text-almi-text-muted">
            {t.goal} — commonly requires {t.requires}.
            {t.caveat ? ` ${t.caveat}` : " Confirm the current requirements with the body that runs the exam."}
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {examsByTrack(t.track).map((exam) => (
              <ExamCard key={exam.slug} exam={exam} />
            ))}
          </div>
        </section>
      ))}

      <p className="text-xs text-almi-text-muted">
        Every task here is written from scratch by AlmiSwiss. We never copy or reproduce official
        test material, and we are not affiliated with fide, SEM, or the bodies behind telc, Goethe,
        DELF and TCF. Readiness bands are for practice only —
        confirm what you need with the body that decides it: your cantonal migration authority and your commune for an ordinary naturalisation, SEM for the facilitated route, and a recognised test centre for the test itself.
      </p>
    </div>
  );
}
