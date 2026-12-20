"use client";

// RR-447 · the runner for every AlmiSwiss timed mock (fide, fide for the C permit, getting started; German and French).
//
// - Parts in fide order: Verstehen, Sprechen, Lesen, Schreiben. Each part runs on its own countdown to a fixed end time
//   (a slow tab cannot stretch it). At 0:00 the part closes on its own and the next one opens; after the last part the
//   mock is submitted automatically. The learner may end a part early. The minutes are practice timing, and the page
//   says so.
// - Verstehen: each clip plays ONCE after a short reading time (PlayOnceFragment); the question and options are on the
//   screen. No transcript during the mock.
// - Speaking answers are TYPED (what you would say) and graded as text. The page says so.
// - Nothing is marked until Finish. Then /api/ch/mock/submit marks the objective tasks against server-held keys and
//   returns the review material (right answers, transcripts, model answers); each writing/speaking answer goes to the
//   EXISTING AI grader (/api/ch/grade), with its existing limits. No self-rating.
// - The review gives an ESTIMATED LEVEL per part against the chosen pair (lib/ch/mock-shared.ts): never pass or fail,
//   never "official".
import { MIN_GRADE_CHARS, countWords, gradableLength } from "@/lib/ch/word-count";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MockClientItem, MockMark, MockReveal } from "@/lib/ch/mocks";
import {
  BAND_SHARE,
  ESTIMATE_LABEL,
  ESTIMATE_RULE,
  LEVEL_PAIRS,
  estimateLevel,
  levelWords,
  type MockPartMeta,
  type PairSlug,
  type TaskShare,
} from "@/lib/ch/mock-shared";
import type { PlayState } from "@/lib/ch/play-once";
import type { McqPayload, ProductivePayload } from "@/lib/ch/types";
import { ObjectiveTask } from "./ObjectiveTask";
import { PlayOnceFragment } from "./PlayOnceFragment";
import { gradeProductive, type AiFeedback, type RunnerItem } from "./shared";

type Phase = "intro" | "running" | "marking" | "done";
type AiResult = { status: "graded"; feedback: AiFeedback } | { status: "unavailable" } | { status: "error"; message: string } | { status: "short" } | { status: "empty" };
interface Step { part: MockPartMeta; label: string; items: MockClientItem[] }

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const asRunner = (it: MockClientItem) => it as unknown as RunnerItem;

export function MockFormRunner({
  examSlug,
  examName,
  language,
  pair,
  seed,
  parts,
  items,
  readSeconds,
}: {
  examSlug: string;
  examName: string;
  language: "DE" | "FR" | "IT";
  pair: PairSlug;
  seed: number;
  parts: MockPartMeta[];
  items: MockClientItem[];
  readSeconds: number;
}) {
  const steps = useMemo<Step[]>(
    () =>
      parts.map((p, i) => ({
        part: p,
        label: `${p.name[language]} (${i + 1}/${parts.length})`,
        items: items.filter((it) => it.skill === p.skill),
      })),
    [items, language, parts],
  );
  const [phase, setPhase] = useState<Phase>("intro");
  const [idx, setIdx] = useState(0);
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const [responses, setResponses] = useState<Record<string, unknown>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [plays, setPlays] = useState<Record<string, PlayState>>({});
  const [marks, setMarks] = useState<MockMark[]>([]);
  const [reveal, setReveal] = useState<Map<string, MockReveal>>(new Map());
  const [ai, setAi] = useState<Record<string, AiResult>>({});
  const [error, setError] = useState<string | null>(null);
  const responsesRef = useRef(responses);
  responsesRef.current = responses;
  const textsRef = useRef(texts);
  textsRef.current = texts;
  const closing = useRef(false);

  const step = steps[idx];
  const remaining = phase === "running" ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
  const last = idx === steps.length - 1;

  const finish = useCallback(async () => {
    setPhase("marking");
    setError(null);
    try {
      const res = await fetch("/api/ch/mock/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exam: examSlug, pair, seed, responses: responsesRef.current }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; marks?: MockMark[]; reveal?: MockReveal[] } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? "The mock could not be marked. Your answers are still here; try again.");
      setMarks(data.marks ?? []);
      setReveal(new Map((data.reveal ?? []).map((r) => [r.itemId, r])));
      setPhase("done");
      // each writing/speaking answer → the existing AI grader (same route, same limits as practice), a few at a time
      const queue = items.filter((i) => !i.objective);
      const work = async () => {
        for (let it = queue.shift(); it; it = queue.shift()) {
          const id = it.id;
          const text = (textsRef.current[id] ?? "").trim();
          if (!text) { setAi((a) => ({ ...a, [id]: { status: "empty" } })); continue; }
          if (gradableLength(text) < MIN_GRADE_CHARS) { setAi((a) => ({ ...a, [id]: { status: "short" } })); continue; }
          const r = await gradeProductive({ itemId: id, response: text });
          setAi((a) => ({ ...a, [id]: r.status === "graded" ? { status: "graded", feedback: r.feedback } : r }));
        }
      };
      await Promise.all([work(), work(), work()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("running");
    }
  }, [examSlug, items, pair, seed]);

  const endStep = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (last) {
      void finish();
    } else {
      setIdx((i) => i + 1);
      setEndsAt(Date.now() + steps[idx + 1].part.minutes * 60 * 1000);
      setNow(Date.now());
    }
    window.scrollTo({ top: 0 });
    setTimeout(() => (closing.current = false), 300);
  }, [finish, idx, last, steps]);

  useEffect(() => {
    if (phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);
  // auto-submit: when the clock of the part reaches 0 the part closes; after the last part the mock is marked
  useEffect(() => {
    if (phase === "running" && endsAt > 0 && now >= endsAt) endStep();
  }, [endStep, endsAt, now, phase]);

  function start() {
    setIdx(0);
    setEndsAt(Date.now() + steps[0].part.minutes * 60 * 1000);
    setNow(Date.now());
    setPhase("running");
  }

  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-almi-accent/40 bg-almi-accent/10 px-4 py-6 text-sm text-almi-ink">
        No mock content is available for this exam yet.
      </div>
    );
  }

  if (phase === "intro") {
    return (
      <div className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6">
        <p className="font-semibold text-almi-ink">{examName} · level pair {LEVEL_PAIRS[pair].label}</p>
        <ul className="mt-3 space-y-1 text-sm text-almi-text">
          {steps.map((s) => (
            <li key={s.part.skill}>
              {s.part.name[language]}: {s.items.length} {s.part.skill === "LISTENING" || s.part.skill === "READING" ? "questions" : "tasks"}, {s.part.minutes} minutes
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-almi-text">
          The minutes are practice timing, not the real test&apos;s. Each part has its own clock, which starts when the part
          opens; at 0:00 the part closes and the next one opens, and after the last part your answers are submitted
          automatically. In {parts[0].name[language]} each clip plays once, after {readSeconds} seconds of reading time,
          with no replay and no transcript. Speaking answers are typed: write what you would say. They are graded as text,
          not as speech. Nothing is marked until the end. Then you see an estimated level per part, the right answers, the
          transcripts, AI feedback on your writing and speaking, and a model answer for each task. This is practice in the
          style of the fide test, not a fide result.
        </p>
        <button onClick={start} className="mt-5 min-h-[44px] rounded-full bg-almi-coral px-7 py-3 font-semibold text-almi-ink hover:bg-almi-coral-deep">
          Start the mock
        </button>
      </div>
    );
  }

  if (phase === "done") return <Review pair={pair} steps={steps} language={language} marks={marks} reveal={reveal} ai={ai} texts={texts} />;

  const busy = Object.values(plays).some((s) => s === "reading" || s === "starting" || s === "playing");
  return (
    <div>
      <div className="sticky top-[7.25rem] z-10 mb-5 [:fullscreen_&]:top-0 flex items-center justify-between gap-3 rounded-xl border border-almi-bg-peach bg-almi-paper/95 px-4 py-3 backdrop-blur">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          {examName} · {step.label}
        </p>
        <span role="timer" aria-label="Time left in this part" className="font-mono text-lg font-semibold text-almi-ink">
          {clock(remaining)}
        </span>
      </div>
      <div className="space-y-5">
        {step.items.map((it, i) => (
          <div key={it.id} className="space-y-3 rounded-2xl border border-almi-bg-peach bg-almi-paper p-5">
            <p className="text-xs text-almi-text-muted">
              {i + 1} / {step.items.length}
            </p>
            <h3 className="text-base font-semibold text-almi-ink">{it.title}</h3>
            {it.prompt ? <p className="text-sm text-almi-text">{it.prompt}</p> : null}
            {it.audioUrl ? (
              <PlayOnceFragment
                src={it.audioUrl}
                readSeconds={readSeconds}
                state={plays[it.id] ?? "ready"}
                onState={(s) => setPlays((p) => ({ ...p, [it.id]: s }))}
                otherBusy={busy && !["reading", "starting", "playing"].includes(plays[it.id] ?? "ready")}
              />
            ) : null}
            {it.objective ? (
              <ObjectiveTask
                item={asRunner(it)}
                disabled={phase !== "running"}
                onChange={(r) => setResponses((x) => ({ ...x, [it.id]: r }))}
              />
            ) : (
              <ProductiveTask it={it} text={texts[it.id] ?? ""} disabled={phase !== "running"} onText={(t) => setTexts((x) => ({ ...x, [it.id]: t }))} />
            )}
          </div>
        ))}
      </div>
      {error && <p className="mt-5 rounded-xl bg-almi-coral/10 px-4 py-3 text-sm text-almi-coral-deep">{error}</p>}
      <button
        onClick={endStep}
        disabled={phase !== "running"}
        className="mt-6 min-h-[44px] rounded-full bg-almi-coral px-7 py-3 font-semibold text-almi-ink hover:bg-almi-coral-deep disabled:opacity-40"
      >
        {phase === "marking" ? "Marking…" : last ? "Finish & see my results" : `End this part · next: ${steps[idx + 1].part.name[language]}`}
      </button>
    </div>
  );
}

const words = countWords; // RR-485: a word has a letter or a digit in it

function ProductiveTask({ it, text, disabled, onText }: { it: MockClientItem; text: string; disabled: boolean; onText: (t: string) => void }) {
  const p = (it.payload ?? {}) as ProductivePayload;
  const speaking = it.skill === "SPEAKING";
  return (
    <div className="space-y-2">
      {p.part ? <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{p.part}</p> : null}
      {p.stimulus ? <p className="whitespace-pre-line rounded-lg bg-almi-bg-peach/30 p-3 text-sm text-almi-ink">{p.stimulus}</p> : null}
      {p.criteria?.length ? (
        <ul className="list-disc pl-5 text-xs text-almi-text-muted">
          {p.criteria.map((c) => <li key={c}>{c}</li>)}
        </ul>
      ) : null}
      {speaking ? (
        <p className="text-xs text-almi-text-muted">
          {p.prepSeconds ? `Preparation: ${p.prepSeconds} seconds. ` : ""}
          {p.minSeconds ? `Aim for about ${p.minSeconds} seconds of speech. ` : ""}Type what you would say; it is graded as text, not your pronunciation.
        </p>
      ) : null}
      <textarea
        value={text}
        disabled={disabled}
        onChange={(e) => onText(e.target.value)}
        rows={speaking ? 4 : 8}
        placeholder={speaking ? "Type what you would say" : "Type your answer"}
        className="w-full rounded-lg border border-almi-bg-peach bg-almi-paper p-3 text-sm text-almi-ink"
      />
      <p className="text-xs text-almi-text-muted">
        {p.wordRange
          ? `${words(text)} words · aim for ${p.wordRange[0]}–${p.wordRange[1]}`
          : `${text.trim().length} characters${p.charBand ? ` · aim for ${p.charBand.min}–${p.charBand.max}` : ""}`}
      </p>
    </div>
  );
}

function Review({
  pair,
  steps,
  language,
  marks,
  reveal,
  ai,
  texts,
}: {
  pair: PairSlug;
  steps: Step[];
  language: "DE" | "FR" | "IT";
  marks: MockMark[];
  reveal: Map<string, MockReveal>;
  ai: Record<string, AiResult>;
  texts: Record<string, string>;
}) {
  const markOf = (id: string) => marks.find((m) => m.itemId === id);
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-6">
        <p className="font-semibold text-almi-ink">Your estimated level per part · level pair {LEVEL_PAIRS[pair].label}</p>
        <table className="mt-3 w-full text-sm">
          <caption className="caption-top pb-1 text-left text-xs font-semibold uppercase tracking-wide text-almi-coral-deep">
            {ESTIMATE_LABEL}
          </caption>
          <tbody>
            {steps.map((s) => {
              const objective = s.items.some((i) => i.objective);
              let shares: TaskShare[];
              let detail: string;
              let waiting = 0;
              if (objective) {
                const ms = s.items.map((i) => markOf(i.id)).filter((m): m is MockMark => !!m);
                shares = ms.map((m) => ({ share: m.max ? m.points / m.max : 0, level: m.level }));
                detail = `${ms.reduce((n, m) => n + m.points, 0)} of ${ms.reduce((n, m) => n + m.max, 0)} points`;
              } else {
                const rs = s.items.map((i) => ({ i, r: ai[i.id] }));
                waiting = rs.filter((x) => !x.r).length;
                const graded = rs.filter((x) => x.r?.status === "graded") as { i: MockClientItem; r: { status: "graded"; feedback: AiFeedback } }[];
                // an empty or too-short answer counts as BELOW; a task the AI could not grade is left out
                const blank = rs.filter((x) => x.r?.status === "empty" || x.r?.status === "short");
                shares = [
                  ...graded.map((x) => ({ share: BAND_SHARE[x.r.feedback.band] ?? 0, level: x.i.cefr })),
                  ...blank.map((x) => ({ share: 0, level: x.i.cefr })),
                ];
                detail = waiting ? `AI feedback: ${s.items.length - waiting} of ${s.items.length} ready…` : `${graded.length} of ${s.items.length} task(s) graded by AI`;
              }
              const est = waiting ? null : estimateLevel(pair, shares);
              return (
                <tr key={s.part.skill} className="border-t border-almi-bg-peach">
                  <td className="py-2 font-semibold text-almi-ink">{s.part.name[language]}</td>
                  <td className="py-2 text-almi-text-muted">{detail}</td>
                  <td className="py-2 text-right font-semibold text-almi-ink">{waiting ? "…" : `Estimated level: ${levelWords(est)}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-almi-text-muted">{ESTIMATE_RULE}</p>
      </div>

      {steps.flatMap((s) =>
        s.items.map((it) => {
          const r = reveal.get(it.id);
          const m = markOf(it.id);
          return (
            <div key={it.id} className="rounded-2xl border border-almi-bg-peach bg-almi-paper p-5 text-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
                {s.part.name[language]}{it.cefr ? ` · ${it.cefr}` : ""} · {it.title}
              </p>
              {it.audioUrl ? <audio controls preload="none" src={it.audioUrl} className="my-2 min-h-[40px] w-full" /> : null}
              {r?.transcript ? (
                <details className="my-2">
                  <summary className="cursor-pointer text-almi-text-muted">Transcript</summary>
                  <p className="mt-2 whitespace-pre-wrap text-almi-text">{r.transcript}</p>
                </details>
              ) : null}
              {it.objective ? (
                <ObjectiveReview it={it} mark={m} answer={r?.answer} />
              ) : (
                <div className="mt-2 space-y-2">
                  <p className="text-almi-text"><span className="font-semibold">Your answer:</span> {texts[it.id]?.trim() || "(no answer)"}</p>
                  <AiLine r={ai[it.id]} />
                  {r?.modelAnswer ? (
                    <div className="rounded-lg border border-almi-teal/40 p-3">
                      <p className="font-semibold text-almi-ink">Model answer</p>
                      <p className="mt-1 whitespace-pre-line text-almi-text">{r.modelAnswer.text}</p>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          );
        }),
      )}
    </div>
  );
}

function ObjectiveReview({ it, mark, answer }: { it: MockClientItem; mark?: MockMark; answer?: unknown }) {
  const ok = mark && mark.max > 0 && mark.points === mark.max;
  const a = answer as { type?: string; correctIndex?: number } | undefined;
  const p = it.payload as McqPayload | undefined;
  const right = (a?.type === "MCQ_SINGLE" || a?.type === "TRUE_FALSE") && typeof a.correctIndex === "number" ? p?.options?.[a.correctIndex] : undefined;
  return (
    <div className="mt-2">
      <p className={ok ? "font-semibold text-almi-teal" : "font-semibold text-almi-coral-deep"}>
        {ok ? "✓" : "✗"} {mark ? `${mark.points} of ${mark.max}` : "not answered"}
      </p>
      {"question" in (p ?? {}) && p?.question ? <p className="mt-1 text-almi-ink">{p.question}</p> : null}
      {right ? <p className="mt-1 text-almi-text">Right answer: <span className="font-semibold">{right}</span></p> : null}
    </div>
  );
}

function AiLine({ r }: { r?: AiResult }) {
  if (!r) return <p className="text-almi-text-muted">AI feedback: on its way…</p>;
  if (r.status === "empty") return <p className="text-almi-text-muted">AI feedback: no answer was written.</p>;
  if (r.status === "short") return <p className="text-almi-text-muted">AI feedback: the answer is too short to grade (under 20 characters).</p>;
  if (r.status === "unavailable") return <p className="text-almi-text-muted">AI feedback is not available right now. Compare your answer with the model answer below.</p>;
  if (r.status === "error") return <p className="text-almi-coral-deep">AI feedback: {r.message}</p>;
  const f = r.feedback;
  return (
    <div className="rounded-lg border border-almi-bg-peach p-3">
      <p className="font-semibold text-almi-ink">AI estimate: {f.band}</p>
      <p className="mt-1 text-almi-text">{f.summary}</p>
      {f.strengths.length ? <p className="mt-1 text-almi-text"><span className="font-semibold">Strengths:</span> {f.strengths.join(" · ")}</p> : null}
      {f.improvements.length ? <p className="mt-1 text-almi-text"><span className="font-semibold">To improve:</span> {f.improvements.join(" · ")}</p> : null}
    </div>
  );
}
