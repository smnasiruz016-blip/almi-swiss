import Link from "next/link";
import { COURSE_IN, COURSE_LINE, ONLY_A1, TALK_LINE } from "@/lib/teach/inside";
import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth";
import { isBillingEnabled } from "@/lib/billing/plans";
// Family GlobalHeader + GlobalFooter come from the root layout.
import { PricingCheckoutButton } from "./PricingCheckoutButton";
import { ALL_EXAMS } from "@/lib/ch/registry";

export const metadata: Metadata = {
  title: "Pricing — try free for 48 hours, no card",
  description:
    "AlmiSwiss Pro — try free for 48 hours, no card. Then $15/month. Cancel anytime. Honest AI feedback on writing and on typed speaking answers, full timed mocks and readiness bands for fide in German or French. Reading, Listening and local-knowledge practice stay free.",
};

const FEATURES = [
  "Honest AI feedback on writing and speaking (speaking answers are typed and graded as text)",
  "12 full fide-style mocks (6 German, 6 French) in the order, size and timing of the real test, with one oral and one written level as an estimate",
  "Honest readiness — a per-skill band against the real criteria (never a fabricated official result)",
  // Listed from the registry so the plan can never advertise an exam we do not ship.
  `Every track — ${ALL_EXAMS.map((e) => e.name).join(", ")}`,
  "100% original material — never copied from official exam papers",
  ...(COURSE_IN ? [COURSE_LINE, TALK_LINE] : []),
  "Cancel anytime from your account",
];

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ cancelled?: string }>;
}) {
  const user = await getCurrentUser();
  const params = await searchParams;
  const billingLive = isBillingEnabled();

  return (
    <div className="flex flex-1 flex-col bg-almi-bg">
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
        <div className="text-center">
          <h1 className="text-4xl font-semibold text-almi-ink">
            {/* RR-495: a signed-in learner's 48 hours started at sign-up, so the offer is not theirs to take */}
            {user ? "$15/month unlocks Writing, Speaking and the timed mocks." : "Try free for 48 hours, no card. Then $15/month."}
          </h1>
          <p className="mt-3 text-base text-almi-text-muted">
            One subscription. Honest AI feedback and full timed mocks. Cancel anytime.
          </p>
        </div>

        {params.cancelled && (
          <p className="mx-auto mt-6 max-w-md rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3 text-center text-sm text-almi-text">
            Checkout cancelled. You can try again whenever you&apos;re ready.
          </p>
        )}

        {!billingLive && (
          <p className="mx-auto mt-6 max-w-md rounded-xl border border-almi-bg-peach bg-almi-paper px-4 py-3 text-center text-sm text-almi-text-muted">
            Billing is in setup. Sign-ups open shortly — leave your email on the homepage to be notified.
          </p>
        )}

        <div className="mx-auto mt-10 grid max-w-md gap-6">
          <PlanCard
            name="Pro"
            price="$15"
            period="/month"
            blurb="One subscription. Cancel anytime."
            features={FEATURES}
            plan="monthly"
            isLoggedIn={Boolean(user)}
            billingLive={billingLive}
            featured
          />
        </div>

        <p className="mt-10 text-center text-xs text-almi-text-muted">
          {user ? "" : "No card for the free 48 hours. "}When you unlock, $15 is charged at checkout and then monthly; cancel anytime from your account.
          {COURSE_IN && ` ${ONLY_A1}`}
        </p>
      </main>
    </div>
  );
}

function PlanCard({
  name,
  price,
  period,
  blurb,
  features,
  plan,
  isLoggedIn,
  billingLive,
  featured,
}: {
  name: string;
  price: string;
  period: string;
  blurb: string;
  features: string[];
  plan: "monthly" | "yearly";
  isLoggedIn: boolean;
  billingLive: boolean;
  featured?: boolean;
}) {
  return (
    <div
      className={
        "rounded-2xl border bg-almi-paper p-8 shadow-sm " +
        (featured ? "border-almi-coral/40 ring-2 ring-almi-coral/20" : "border-almi-bg-peach")
      }
    >
      {featured && (
        <p className="mb-3 inline-block rounded-md bg-almi-coral px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-almi-ink">
          Best value
        </p>
      )}
      <h2 className="text-xl font-semibold text-almi-ink">{name}</h2>
      <p className="mt-2">
        <span className="text-4xl font-bold text-almi-ink">{price}</span>
        <span className="text-almi-text-muted">{period}</span>
      </p>
      <p className="mt-2 text-sm text-almi-text-muted">{blurb}</p>

      <ul className="mt-6 space-y-2 text-sm text-almi-text">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <span aria-hidden className="mt-1 inline-block h-1.5 w-1.5 flex-shrink-0 rounded-full bg-almi-teal" />
            <span>{f}</span>
          </li>
        ))}
      </ul>

      <div className="mt-8">
        {!isLoggedIn ? (
          <Link
            href="/signup"
            className="inline-flex w-full min-h-[44px] items-center justify-center bg-almi-coral px-6 py-3 text-sm font-semibold text-almi-ink hover:bg-almi-coral-deep"
            style={{ borderRadius: 9999 }}
          >
            Try free for 48 hours, no card
          </Link>
        ) : (
          <PricingCheckoutButton plan={plan} disabled={!billingLive} />
        )}
      </div>
    </div>
  );
}
