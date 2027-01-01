"use client";

// A course page that cannot load (for example no database for a moment) says so, and the rest of the site stays as it is.
export default function LearnError({ reset }: { reset: () => void }) {
  return (
    <div className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6">
      <h1 className="text-xl font-semibold text-almi-ink">The course did not open.</h1>
      <p className="mt-2 text-almi-text">This is a fault on our side, not yours. Please try again in a few minutes.</p>
      <button type="button" onClick={reset} className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full bg-almi-coral px-6 font-semibold text-almi-ink hover:bg-almi-coral-deep">
        Try again
      </button>
    </div>
  );
}
