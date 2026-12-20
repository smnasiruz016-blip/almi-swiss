"use client";

// RR-485 · "What does my canton ask?" The answer is only what an official page states (lib/ch/cantons.ts); for a canton we
// have not read, the checker says so and shows the federal minimum.
import { useState } from "react";
import { CANTONS, CHECKED_ON, UNREAD_CANTONS } from "@/lib/ch/cantons";

type Goal = "naturalisation" | "c-ordinary" | "c-early";
const GOALS: { id: Goal; label: string }[] = [
  { id: "naturalisation", label: "Swiss citizenship (ordinary naturalisation)" },
  { id: "c-ordinary", label: "C permit, ordinary route" },
  { id: "c-early", label: "C permit, early route after five years" },
];
const FIELD = "mt-1 w-full rounded-xl border border-almi-bg-peach bg-almi-bg px-3 py-2.5 text-base text-almi-ink";

export function CantonChecker() {
  const [goal, setGoal] = useState<Goal>("naturalisation");
  const [name, setName] = useState("");
  const c = CANTONS.find((x) => x.name === name);
  const all = [...CANTONS.map((x) => x.name), ...UNREAD_CANTONS].sort((a, b) => a.localeCompare(b));
  const permit = goal !== "naturalisation";
  const spoken = goal === "c-ordinary" ? "A2" : c && !permit ? c.oral : "B1";
  const written = permit ? "A1" : c ? c.written : "A2";
  return (
    <section className="rounded-2xl border border-almi-coral/40 bg-almi-paper p-5 sm:p-6" aria-labelledby="checker">
      <h2 id="checker" className="text-xl font-semibold text-almi-ink">Check your canton</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-almi-ink">What do you need it for?
          <select value={goal} onChange={(e) => setGoal(e.target.value as Goal)} className={FIELD}>{GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select>
        </label>
        <label className="text-sm font-medium text-almi-ink">Your canton
          <select value={name} onChange={(e) => setName(e.target.value)} className={FIELD}><option value="">Choose…</option>{all.map((n) => <option key={n}>{n}</option>)}</select>
        </label>
      </div>
      <div aria-live="polite">
        {name ? (
          <div className="mt-5 rounded-xl bg-almi-bg p-4 text-base text-almi-text">
            {spoken && written ? <p className="text-2xl font-semibold text-almi-ink">{spoken} spoken · {written} written</p> : null}
            {permit ? (
              <>
                <p className="mt-2">These are the federal levels. fide covers them. Confirm with the migration office of {name}: we have not checked this canton by canton.</p>
                <p className="mt-2 text-sm">SEM sets them for citizens of countries outside the EU and EFTA. For EU and EFTA citizens other rules apply.</p>
              </>
            ) : c ? (
              <>
                {c.levelNote ? <p className="mt-1 text-sm">{c.levelNote}</p> : null}
                <p className="mt-3"><b className="text-almi-ink">Is fide enough?</b> {c.fide}</p>
                <p className="mt-3"><b className="text-almi-ink">Knowledge test?</b> {c.civics}</p>
                <p className="mt-3 text-sm">{c.sources.map((s, i) => <span key={s.url}>{i ? " · " : "Source: "}<a href={s.url} target="_blank" rel="noopener noreferrer" className="text-almi-coral-deep underline">{s.label}</a></span>)}. Checked on {CHECKED_ON}.</p>
              </>
            ) : (
              <p className="mt-2">This is the federal minimum. We have not read the official page of {name} yet, and some cantons ask for more. Ask your commune which level, which certificate and which knowledge test apply to you.</p>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
