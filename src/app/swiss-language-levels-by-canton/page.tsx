import type { Metadata } from "next";
import Link from "next/link";
import { CANTONS, CHECKED_ON, FEDERAL_SOURCE, FIDE_ENDS_LINE, HANDBOOK_SOURCE, LEVELS_LINE, UNREAD_CANTONS } from "@/lib/ch/cantons";
import { CantonChecker } from "@/components/ch/CantonChecker";

// RR-485 · the canton checker. Facts: lib/ch/cantons.ts (official pages only, with their links and the date they were read).
export const revalidate = false;
const PATH = "/swiss-language-levels-by-canton";

export const metadata: Metadata = {
  title: { absolute: "Swiss citizenship language level by canton: B1 or B2, is fide enough? | AlmiSwiss" },
  description: "Which language level your canton asks for citizenship, whether a fide passport is enough, and whether there is a knowledge test. Official cantonal pages only, with links and the date we read them.",
  alternates: { canonical: PATH },
  openGraph: { title: "Swiss citizenship language level by canton", description: "The level, whether fide is enough, and the knowledge test, from official cantonal pages." },
};

const TH = "border-b border-almi-bg-peach px-3 py-2 text-left text-sm font-semibold text-almi-ink";
const TD = "border-b border-almi-bg-peach px-3 py-3 align-top text-sm text-almi-text";

export default function Page() {
  return (
    <main className="bg-almi-bg text-almi-text">
      <div className="mx-auto max-w-4xl px-6 py-12">
        <p className="text-sm font-bold uppercase tracking-widest text-almi-accent-deep">Requirements · Switzerland</p>
        <h1 className="mt-2 text-3xl font-semibold leading-tight text-almi-ink sm:text-4xl">Which language level does your canton ask for?</h1>
        <p className="mt-3 text-base text-almi-text">{LEVELS_LINE}</p>
        <p className="mt-3 rounded-2xl border-2 border-almi-coral/50 bg-almi-paper p-4 text-base text-almi-ink">{FIDE_ENDS_LINE}</p>
        <div className="mt-8"><CantonChecker /></div>

        <section className="mt-10">
          <h2 className="text-xl font-semibold text-almi-ink">The cantons we have read</h2>
          <p className="mt-2 text-sm text-almi-text-muted">For ordinary naturalisation. Checked on {CHECKED_ON}. Rules change: open the official page before you book a test.</p>
          <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-almi-bg-peach bg-almi-paper md:block">
            <table className="w-full border-collapse">
              <thead><tr><th className={TH}>Canton</th><th className={TH}>Spoken / written</th><th className={TH}>Is fide enough?</th><th className={TH}>Knowledge test</th></tr></thead>
              <tbody>
                {CANTONS.map((c) => (
                  <tr key={c.code}>
                    <th scope="row" className={`${TD} text-left font-semibold text-almi-ink`}>{c.name}</th>
                    <td className={TD}>{c.oral ? <b className="whitespace-nowrap text-almi-ink">{c.oral} / {c.written}</b> : null}{c.levelNote ? <span className="block">{c.levelNote}</span> : null}</td>
                    <td className={TD}>{c.fide}</td>
                    <td className={TD}>{c.civics}<span className="mt-2 block">{c.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-almi-coral-deep underline">{s.label}</a>)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-4 space-y-3 md:hidden">
            {CANTONS.map((c) => (
              <li key={c.code} className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-4 text-sm">
                <p className="text-base font-semibold text-almi-ink">{c.name}{c.oral ? ` · ${c.oral} spoken, ${c.written} written` : ""}</p>
                {c.levelNote ? <p>{c.levelNote}</p> : null}
                <p className="mt-2"><b>Is fide enough?</b> {c.fide}</p>
                <p className="mt-2"><b>Knowledge test:</b> {c.civics}</p>
                {c.sources.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-words text-xs text-almi-coral-deep underline">{s.label}</a>)}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-almi-text">Not read yet: {UNREAD_CANTONS.join(", ")}. For these we show the federal minimum, B1 spoken and A2 written, and nothing else. Ask your commune.</p>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-semibold text-almi-ink">There is no national knowledge test</h2>
          <p className="mt-2 text-base text-almi-text">Cantons and communes decide whether there is a test, and what is in it. The numbers above belong to that canton or commune only. We do not copy their questions; our <Link href="/exams/canton-civic-german" className="font-semibold text-almi-coral-deep underline">local-knowledge practice</Link> is original and is not a mock of any canton&apos;s test.</p>
        </section>

        <section className="mt-10 rounded-2xl border border-almi-bg-peach bg-almi-paper p-6">
          <h2 className="text-xl font-semibold text-almi-ink">Preparing for fide?</h2>
          <p className="mt-2 text-base text-almi-text">Practise reading and listening for free, or take a full fide-style mock with one oral and one written level at the end.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/practice/fide-german" className="inline-flex min-h-[44px] items-center rounded-full bg-almi-coral px-6 py-2 font-semibold text-almi-ink hover:bg-almi-coral-deep">fide in German</Link>
            <Link href="/practice/fide-french" className="inline-flex min-h-[44px] items-center rounded-full bg-almi-coral px-6 py-2 font-semibold text-almi-ink hover:bg-almi-coral-deep">fide in French</Link>
          </div>
        </section>
        <p className="mt-8 text-xs text-almi-text-muted">
          Federal levels: <a className="underline" href={FEDERAL_SOURCE.url} target="_blank" rel="noopener noreferrer">{FEDERAL_SOURCE.label}</a>. fide levels: <a className="underline" href={HANDBOOK_SOURCE.url} target="_blank" rel="noopener noreferrer">{HANDBOOK_SOURCE.label}</a>. AlmiSwiss is not affiliated with SEM, any canton or fide. This is information, not legal advice. See also <Link href="/swiss-naturalisation-language" className="underline">the language side of naturalisation</Link>.
        </p>
      </div>
    </main>
  );
}
