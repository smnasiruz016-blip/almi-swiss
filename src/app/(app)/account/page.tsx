// Account page — plan + email status + target test AND language. The language is
// not a preference here: it is half of what identifies the test.

import Link from "next/link";
import { redirect } from "next/navigation";
import type { SwissExam } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ALL_EXAMS, TRACKS, examBySlug } from "@/lib/ch/registry";
import {
  getUserPlan,
  PLAN_DISPLAY_NAME,
  isProActive,
  isEmailVerified,
} from "@/lib/billing/plans";
import { ResendVerificationButton } from "@/components/ResendVerificationButton";
import { getMyReview } from "@/lib/reviews";
import { ReviewCard } from "@/components/reviews/ReviewCard";

const EXAM_VALUES = ALL_EXAMS.map((e) => e.exam) as string[];

async function setExam(formData: FormData) {
  "use server";
  const user = await requireUser();

  // The form posts a registry SLUG, not an exam enum. `exam` alone cannot identify
  // what someone is preparing for here: FIDE is the exam for CITIZENSHIP, C_PERMIT
  // and GETTING_STARTED, in German and in French — five entries, one enum value. The
  // inherited version posted `e.exam`, so three <option>s rendered with value="FIDE"
  // and the browser could not tell them apart; whichever the user picked, they got
  // the first match. Slugs are unique per entry, so resolve both fields from one.
  const slug = String(formData.get("exam") ?? "");
  const entry = examBySlug(slug);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      targetExam: entry ? entry.exam : null,
      // Inseparable from targetExam — storing one without the other leaves a user
      // whose "goal" cannot be resolved back to a set of items.
      targetLanguage: entry ? entry.language : null,
    },
  });
  redirect("/account?saved=1");
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string; upgraded?: string; saved?: string; needexam?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;

  // Resolve the stored (exam, language) pair back to the slug the picker uses.
  // Both are needed — targetExam alone is ambiguous across tracks and languages.
  const currentSlug =
    ALL_EXAMS.find((e) => e.exam === user.targetExam && e.language === user.targetLanguage)?.slug ?? "";
  const plan = getUserPlan(user);
  const proActive = isProActive(user);
  const verified = isEmailVerified(user);
  const myReview = await getMyReview();

  return (
    <div className="space-y-8">
      {params.welcome && (
        <div className="rounded-xl border border-almi-teal/30 bg-almi-teal/10 px-4 py-3 text-sm text-almi-ink">
          Welcome, {user.name ?? "friend"}. Check your inbox for the verification link.
        </div>
      )}
      {params.upgraded && (
        <div className="rounded-xl border border-almi-teal/30 bg-almi-teal/10 px-4 py-3 text-sm text-almi-ink">
          Subscription active. Everything is unlocked.
        </div>
      )}
      {params.saved && (
        <div className="rounded-xl border border-almi-teal/30 bg-almi-teal/10 px-4 py-3 text-sm text-almi-ink">
          Saved. Your practice and timed mock now run at the exam you chose.
        </div>
      )}
      {params.needexam && (
        <div className="rounded-xl border border-almi-accent/40 bg-almi-accent/10 px-4 py-3 text-sm text-almi-ink">
          Choose which exam you&apos;re preparing for below to start practising.
        </div>
      )}

      <header>
        <h1 className="text-3xl font-semibold text-almi-ink">Your account</h1>
        <p className="mt-1 text-sm text-almi-text-muted">{user.email}</p>
      </header>

      <section className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-almi-ink">Plan</h2>
        <p className="mt-1 text-sm text-almi-text">
          <span className="font-semibold">{PLAN_DISPLAY_NAME[plan]}</span>
          {user.subscriptionStatus && (
            <span className="ml-2 rounded-md bg-almi-bg-peach px-2 py-0.5 text-xs uppercase tracking-wide text-almi-ink">
              {user.subscriptionStatus}
            </span>
          )}
        </p>
        {user.subscriptionCurrentPeriodEnd && (
          <p className="mt-2 text-xs text-almi-text-muted">
            {user.subscriptionCancelAtPeriodEnd ? "Ends" : "Renews"}{" "}
            {new Date(user.subscriptionCurrentPeriodEnd).toLocaleDateString()}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-3">
          {proActive ? (
            <form action="/api/billing/portal" method="POST">
              <button
                type="submit"
                className="inline-flex min-h-[40px] items-center justify-center rounded-md border border-almi-ink/15 bg-almi-paper px-4 py-2 text-sm font-semibold text-almi-ink hover:border-almi-coral"
              >
                Manage subscription
              </button>
            </form>
          ) : (
            <Link
              href="/pricing"
              className="inline-flex min-h-[40px] items-center justify-center bg-almi-coral px-4 py-2 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep"
              style={{ borderRadius: 6 }}
            >
              Unlock for $12/month
            </Link>
          )}
        </div>
        {!proActive && (
          <p className="mt-3 text-sm text-almi-text-muted">
            Reading, Listening and local-knowledge practice is free. For the first 48 hours after sign-up (no card) you can
            also practise Writing and Speaking, with 1 AI-scored Writing and 1 AI-scored Speaking. Unlock for $12/month for
            unlimited AI feedback and the timed practice mock; cancel anytime.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-almi-ink">Email</h2>
        <p className="mt-1 text-sm text-almi-text">
          {user.email}{" "}
          {verified ? (
            <span className="ml-2 rounded-md bg-almi-teal/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-almi-teal">
              Verified
            </span>
          ) : (
            <span className="ml-2 rounded-md bg-almi-coral/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-almi-coral-deep">
              Not verified
            </span>
          )}
        </p>
        {!verified && (
          <>
            <p className="mt-3 text-sm text-almi-text-muted">
              Didn&apos;t get the link? Resend it — paid features stay locked until your email is verified.
            </p>
            <ResendVerificationButton email={user.email} />
          </>
        )}
      </section>

      <section className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-almi-ink">What are you preparing for?</h2>
        <p className="mt-1 text-sm text-almi-text-muted">
          Pick your goal and the language your canton uses — both, because “fide” on its own does not identify a test. This sets the default for your practice and timed mock. You can change it any time.
        </p>
        <form action={setExam} className="mt-4 flex flex-wrap items-center gap-3">
          <select
            name="exam"
            defaultValue={currentSlug}
            className="min-h-[40px] w-full min-w-0 max-w-full rounded-md border border-almi-bg-peach bg-almi-bg px-3 py-2 text-sm text-almi-ink sm:w-auto"
          >
            <option value="">Not set</option>
            {TRACKS.map((t) => (
              <optgroup key={t.track} label={`${t.label} — ${t.requires}`}>
                {ALL_EXAMS.filter((e) => e.track === t.track).map((e) => (
                  <option key={e.slug} value={e.slug}>
                    {e.name} · {e.cefr}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center justify-center rounded-md bg-almi-coral px-4 py-2 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep"
          >
            Save
          </button>
        </form>
        <p className="mt-2 text-xs text-almi-text-muted">
          Not sure? Only your canton and commune can tell you what your procedure asks, and which language it runs in. That is one email, and it is the only way to learn your real bar.
        </p>
      </section>

      <ReviewCard initial={myReview} />

      <section className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-6 text-center">
        <p className="text-sm text-almi-text">Ready to practise?</p>
        <Link
          href="/practice"
          className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-full bg-almi-coral px-6 py-3 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep"
        >
          Choose a Test →
        </Link>
      </section>
    </div>
  );
}
