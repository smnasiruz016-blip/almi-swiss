// Exam page — lists the skills for one exam (each → a runner) plus a full timed
// mock link. Reading/Listening are free. RR-399 A5: Writing/Speaking carry an honest badge
// (the free AI check in the 48 hours, then "Unlock"), never "Pro"; paid users see none.

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { FreeTimeBanner } from "@/components/FreeTimeBanner";
import { hasPaidAccess } from "@/lib/billing/plans";
import { isTasteActive } from "@/lib/billing/taste";
import { aiBadge } from "@/lib/billing/ai-badge";
import { countAiScored } from "@/lib/ch/free-ai-used";
import { examBySlug, SKILL_LABELS, TRACKS } from "@/lib/ch/registry";
import { mockFormOf } from "@/lib/ch/mocks";
import { fideMocksFor } from "@/lib/ch/fide-mocks";
import { isFreeSkill } from "@/lib/ch/types";
import type { SwissSkill, SwissTrack } from "@/lib/ch/types";

// Derived from TRACKS so the tree and these labels can never drift apart.
const TRACK_LABEL: Record<SwissTrack, string> = Object.fromEntries(
  TRACKS.map((t) => [t.track, `${t.label} — ${t.requires}`]),
) as Record<SwissTrack, string>;

export default async function ExamPage({
  params,
}: {
  params: Promise<{ exam: string }>;
}) {
  const user = await requireUser();
  const { exam: examSlug } = await params;
  const exam = examBySlug(examSlug);
  if (!exam) notFound();
  const fullMocks = exam.exam === "FIDE" && exam.track !== "GETTING_STARTED" ? fideMocksFor(exam.language).length : 0;

  // RR-399 A5: the honest Writing/Speaking badge. The used count (the AI route's own ledger count) is read only inside the free 48 hours.
  const paid = hasPaidAccess(user);
  const tasteActive = !paid && isTasteActive(user);
  const [usedWriting, usedSpeaking] = tasteActive
    ? await Promise.all([countAiScored(user.id, "WRITING"), countAiScored(user.id, "SPEAKING")])
    : [0, 0];
  const badgeFor = (skill: SwissSkill) =>
    skill === "WRITING" || skill === "SPEAKING"
      ? aiBadge({ paid, tasteActive, kind: skill, used: skill === "WRITING" ? usedWriting : usedSpeaking })
      : null;

  return (
    <div className="space-y-8">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          <Link href="/practice" className="hover:underline">
            Choose a test
          </Link>{" "}
          · {TRACK_LABEL[exam.track]}
        </p>
        <div className="mt-1 flex flex-wrap items-baseline gap-3">
          <h1 className="text-3xl font-semibold text-almi-ink">{exam.name}</h1>
          <span className="rounded-full bg-almi-teal/15 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-almi-teal">
            {exam.cefr}
          </span>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-almi-text">{exam.blurb}</p>
      </header>

      {/* RR-397: hours left in the free 48 hours (no card), or the honest unlock line; nothing for paying users */}
      <FreeTimeBanner user={user} />

      <section>
        <h2 className="text-lg font-semibold text-almi-ink">Practise by skill</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {exam.skills.map((skill: SwissSkill) => {
            const free = isFreeSkill(skill);
            const label = SKILL_LABELS[skill];
            const badge = badgeFor(skill);
            return (
              <Link
                key={skill}
                href={`/practice/${exam.slug}/${skill.toLowerCase()}`}
                className="flex flex-col rounded-2xl border border-almi-bg-peach bg-almi-paper p-5 shadow-sm transition hover:border-almi-coral"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-base font-semibold text-almi-ink">{label.en}</h3>
                  {free ? (
                    <span className="rounded-full bg-almi-teal/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-almi-teal">
                      Free
                    </span>
                  ) : badge ? (
                    <span
                      data-ai-badge={badge.tone}
                      className={
                        badge.tone === "free"
                          ? "rounded-full bg-almi-teal/15 px-2 py-0.5 text-right text-[11px] font-bold text-almi-teal"
                          : "rounded-full bg-almi-coral px-2 py-0.5 text-right text-[11px] font-bold text-almi-ink"
                      }
                    >
                      {badge.label}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-almi-text-muted">{label.local[exam.language]}</p>
                <p className="mt-3 text-sm font-semibold text-almi-coral">Practise →</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Only where a mock exists. Absent mockMinutes = there is no exam to mock, so
          there is no card — canton-civic used to render this block directly beneath a
          blurb that says "This is preparation, not a mock". See ExamMeta.mockMinutes. */}
      {exam.mockMinutes ? (
        <Link
          href={`/practice/${exam.slug}/mock`}
          className="block rounded-2xl border border-almi-coral/40 bg-almi-coral/10 p-6 shadow-sm transition hover:border-almi-coral"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span aria-hidden className="text-xl">🏁</span>
                <h2 className="text-lg font-semibold text-almi-ink">{fullMocks ? `${fullMocks} full mock exams and a short one` : "Timed practice mock"}</h2>
                <span className="rounded-full bg-almi-coral px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-almi-ink">
                  Pro
                </span>
              </div>
              <p className="mt-2 max-w-xl text-sm text-almi-text">
                {fullMocks ? `${fullMocks} full mocks in the order, size and timing of the fide test, with one oral and one written level at the end. ` : ""}
                {fullMocks ? "The short mock has four" : "Four"} parts, each on its own countdown ({mockFormOf(exam)?.parts.reduce((n, p) => n + p.minutes, 0)}{" "}minutes of
                practice timing). Writing and speaking graded by AI, then an estimated level per part and a model
                answer for each task — never an official result.
              </p>
            </div>
            <span className="text-sm font-semibold text-almi-coral">{fullMocks ? "Choose a mock" : "Start the timed mock"} →</span>
          </div>
        </Link>
      ) : null}

      <p className="text-xs text-almi-text-muted">
        Original to AlmiSwiss — never copied from official test material. Every readout is a
        practice estimate.
      </p>
    </div>
  );
}
