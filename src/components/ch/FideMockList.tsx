// RR-485 · the six full fide-style mocks of one language, for the mock page. Server component: titles only.
import Link from "next/link";
import { fideMocksFor } from "@/lib/ch/fide-mocks";

export function FideMockList({ language, examSlug }: { language: string; examSlug: string }) {
  const mocks = fideMocksFor(language);
  if (!mocks.length) return null;
  return (
    <section className="rounded-2xl border border-almi-coral/40 bg-almi-paper p-6" aria-labelledby="full-mocks">
      <h2 id="full-mocks" className="text-lg font-semibold text-almi-ink">Full fide-style mocks</h2>
      <p className="mt-1 text-sm text-almi-text">
        The order and size of the real test: about 15 minutes speaking, about 15 minutes listening, then 60 minutes reading and
        writing. The result is one oral and one written level, combined as fide does it, as an estimate.
      </p>
      {(["A1-A2", "A2-B1"] as const).map((route) => (
        <div key={route} className="mt-4">
          <h3 className="text-sm font-semibold text-almi-ink">{route.replace("-", "–")}</h3>
          <ul className="mt-2 grid gap-2">
            {mocks.filter((m) => m.route === route).map((m, n) => (
              <li key={m.slug}>
                <Link href={`/practice/${examSlug}/mock/${m.slug}`} className="flex min-h-[44px] items-center justify-between gap-3 rounded-xl border border-almi-bg-peach px-4 py-2.5 text-sm text-almi-ink hover:border-almi-coral">
                  <span><b>Mock {n + 1}</b> · <span lang={language.toLowerCase()}>{m.setting}</span></span>
                  <span aria-hidden>→</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
