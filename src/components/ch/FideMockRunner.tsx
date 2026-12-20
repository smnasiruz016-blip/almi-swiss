"use client";

// RR-485 · the runner for the full fide-style mocks (6 German, 6 French), in the order and size of the real test:
// speaking about 15 minutes, listening about 15 minutes (each recording at most twice), then 60 minutes for all reading and
// writing modules on ONE clock.
//
// - The network mock countdown standard (lib/ch/mock-clock.ts): every part's deadline and answers live in the browser, so a
//   reload keeps the clock; an unfinished attempt asks "Resume mock" / "Start a new mock"; at 0:00 the part locks, keeps
//   what was answered and offers the next part; a part that ran out while the learner was away is never submitted silently.
// - Speaking: the examiner is a recorded voice. The learner answers aloud, with a guide time per answer, and can record;
//   the recording never leaves the device. After the part, on no clock and outside the exam, the learner types what they
//   said, because the AI feedback reads text. The page says so.
// - The examiner's lines, the transcripts, what each picture shows, the keys and the model answers are NOT in the page:
//   they arrive with the marks from /api/ch/fide-mock/submit, after the end.
// - The result is one oral and one written level, combined the way the fide Test Handbook combines them, always labelled an
//   estimate. A band per skill is shown for study.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AWAY_COPY, RESUME_MOCK, START_AGAIN, START_NEW_MOCK, SUBMIT_WHAT_I_HAD, TIME_UP_COPY,
  hasUnfinished, newDeadline, parseStored, phaseOnLoad, resumeIndex, secondsLeft, storageKey, type StoredSection,
} from "@/lib/ch/mock-clock";
import { MIN_GRADE_CHARS, countWords, gradableLength } from "@/lib/ch/word-count";
import { ESTIMATE_LABEL } from "@/lib/ch/mock-shared";
import {
  FIDE_ESTIMATE_NOTE, HANDBOOK_URL, PART_MINUTES, fideResult, skillBand,
  type FideMark, type FideMockClient, type FideReveal, type FideSkill, type ListenBlockClient, type ListenClient, type SpeakClient, type WrittenClient,
} from "@/lib/ch/fide-shared";
import { useMicRecorder } from "./useMicRecorder";

type Part = "speaking" | "typing" | "listening" | "written";
const PARTS: Part[] = ["speaking", "typing", "listening", "written"];
/** The typing step is not part of the exam: its clock is a week long and is not shown. */
const MINUTES: Record<Part, number> = { speaking: PART_MINUTES.speaking, typing: 7 * 24 * 60, listening: PART_MINUTES.listening, written: PART_MINUTES.written };
const PART_NAME: Record<Part, { DE: string; FR: string; en: string }> = {
  speaking: { DE: "Sprechen", FR: "Parler", en: "Speaking" },
  typing: { DE: "Was haben Sie gesagt?", FR: "Qu'avez-vous dit ?", en: "Type what you said (not part of the exam, no clock)" },
  listening: { DE: "Verstehen", FR: "Comprendre", en: "Listening" },
  written: { DE: "Lesen und Schreiben", FR: "Lire et écrire", en: "Reading and writing" },
};
const MAX_PLAYS = 2;

type Phase = "loading" | "intro" | "resume" | "running" | "timeup" | "away" | "marking" | "failed" | "done";
type Answers = Record<string, string>;
type Feedback = { band: string; summary: string; strengths: string[]; improvements: string[] };
type Ai = { status: "graded"; feedback: Feedback } | { status: "empty" } | { status: "short" } | { status: "unavailable" } | { status: "waiting" } | { status: "error"; message: string };

/** Which part a stored value belongs to. Keys: "say:<task>|<turn>" typed speech · "turn:<task>" where a conversation is ·
 *  "play:<clip>" how often it played · "<item>" / "<task>|<n>" answers. */
const ownerOf = (key: string): Part => (key.startsWith("say:") ? "typing" : key.startsWith("turn:") || /-S\d/.test(key) ? "speaking" : /-L\d/.test(key) ? "listening" : "written");

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const readStore = (key: string): StoredSection | null => { try { return parseStored(localStorage.getItem(key)); } catch { return null; } };
const writeStore = (key: string, v: StoredSection | null) => {
  try { if (v) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch { /* storage unavailable: the clock still runs for this visit */ }
};
function beep() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const c = new Ctx(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.18);
    o.onended = () => void c.close();
  } catch { /* no sound: the clock is on the screen */ }
}

const CARD = "rounded-2xl border border-almi-bg-peach bg-almi-paper p-5";
const PRIMARY = "rounded-full bg-almi-coral px-6 py-2.5 font-semibold text-almi-ink hover:bg-almi-coral-deep disabled:opacity-40";
const SECONDARY = "rounded-full border border-almi-bg-peach px-5 py-2 text-sm font-semibold text-almi-ink hover:border-almi-coral disabled:opacity-40";
const FIELD = "mt-1 w-full rounded-xl border border-almi-bg-peach bg-almi-bg px-3 py-2 text-base text-almi-ink focus:border-almi-coral focus:outline-none disabled:opacity-70";

export function FideMockRunner({ mock, examSlug }: { mock: FideMockClient; examSlug: string }) {
  const L = mock.language;
  const keys = useMemo(() => PARTS.map((p) => storageKey("fide", mock.slug, p)), [mock.slug]);
  const weights = useMemo(() => Object.fromEntries(mock.written.map((m) => [m.module, m.weight])), [mock.written]);

  const [phase, setPhase] = useState<Phase>("loading");
  const [idx, setIdx] = useState(0);
  const [endsAt, setEndsAt] = useState(0);
  const [now, setNow] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [recordings, setRecordings] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ marks: FideMark[]; reveal: FideReveal } | null>(null);
  const [ai, setAi] = useState<Record<string, Ai>>({});
  const [error, setError] = useState<string | null>(null);
  const ref = useRef(answers);
  ref.current = answers;
  const closing = useRef(false);
  const shell = useRef<HTMLDivElement | null>(null);

  const part = PARTS[idx];
  const last = idx === PARTS.length - 1;
  const set = useCallback((k: string, v: string) => setAnswers((a) => ({ ...a, [k]: v })), []);
  const pack = useCallback((i: number): Answers => Object.fromEntries(Object.entries(ref.current).filter(([k]) => ownerOf(k) === PARTS[i])), []);

  useEffect(() => {
    const t = setTimeout(() => setPhase(hasUnfinished(keys.map(readStore)) ? "resume" : "intro"), 0);
    return () => clearTimeout(t);
  }, [keys]);
  useEffect(() => {
    if (phase === "running" && endsAt > 0) writeStore(keys[idx], { deadline: endsAt, answers: pack(idx) });
  }, [answers, phase, idx, endsAt, keys, pack]);

  const open = useCallback((i: number, clear = false) => {
    const d = newDeadline(Date.now(), MINUTES[PARTS[i]]);
    if (clear) {
      const keep = Object.fromEntries(Object.entries(ref.current).filter(([k]) => ownerOf(k) !== PARTS[i]));
      ref.current = keep;
      setAnswers(keep);
      if (PARTS[i] === "speaking") setRecordings({});
    }
    setIdx(i);
    setEndsAt(d);
    setNow(Date.now());
    setPhase("running");
    writeStore(keys[i], { deadline: d, answers: pack(i) });
    window.scrollTo({ top: 0 });
  }, [keys, pack]);

  const close = useCallback((i: number) => {
    writeStore(keys[i], { deadline: readStore(keys[i])?.deadline ?? Date.now(), answers: pack(i), done: true });
  }, [keys, pack]);

  // one AI-marked task → what the grader reads. Null: nothing was written.
  const textFor = useCallback((id: string): string | null => {
    const a = ref.current;
    const numbered = (ks: { label?: string; key: string }[]) => {
      const got = ks.map(({ label, key }, i) => ({ t: (a[key] ?? "").trim(), label, i }));
      return got.some((g) => countWords(g.t)) ? got.map((g) => `${g.i + 1}) ${g.label ? `${g.label} → ` : ""}${g.t || "(no answer)"}`).join("\n") : null;
    };
    const s = mock.speaking.find((t) => t.id === id);
    if (s) return numbered(s.turns.map((_, i) => ({ key: `say:${id}|${i}` })));
    const b = mock.listening.find((x) => x.id === id);
    if (b) return numbered(b.items.map((i) => ({ key: i.id, label: i.question })));
    const w = mock.written.flatMap((m) => m.tasks).find((t) => t.id === id);
    if (w?.additions) return numbered(w.additions.map((label, i) => ({ key: `${id}|add${i}`, label })));
    return countWords(a[id] ?? "") ? a[id].trim() : null;
  }, [mock]);

  const gradeOne = useCallback(async (id: string) => {
    const text = textFor(id);
    if (text === null) { setAi((x) => ({ ...x, [id]: { status: "empty" } })); return; }
    if (gradableLength(text) < MIN_GRADE_CHARS) { setAi((x) => ({ ...x, [id]: { status: "short" } })); return; }
    setAi((x) => ({ ...x, [id]: { status: "waiting" } }));
    let out: Ai;
    try {
      const res = await fetch("/api/ch/grade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId: id, response: text }) });
      const d = (await res.json().catch(() => null)) as ({ ok?: boolean; available?: boolean; error?: string } & Feedback) | null;
      out = !res.ok || !d?.ok ? { status: "error", message: d?.error ?? "The feedback did not arrive." } : d.available ? { status: "graded", feedback: d } : { status: "unavailable" };
    } catch {
      out = { status: "error", message: "The feedback did not arrive. Check your connection and try again." };
    }
    setAi((x) => ({ ...x, [id]: out }));
  }, [textFor]);

  const finish = useCallback(async () => {
    setPhase("marking");
    setError(null);
    try {
      const own = Object.fromEntries(Object.entries(ref.current).filter(([k]) => !/^(say|turn|play):/.test(k)));
      const res = await fetch("/api/ch/fide-mock/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ form: mock.slug, answers: own }) });
      const d = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; marks?: FideMark[]; reveal?: FideReveal } | null;
      if (!res.ok || !d?.ok || !d.marks || !d.reveal) throw new Error(d?.error ?? "The mock could not be marked. Your answers are still here; try again.");
      setResult({ marks: d.marks, reveal: d.reveal });
      setPhase("done");
      for (const k of keys) writeStore(k, null); // finished: nothing left to resume
      const queue = d.marks.filter((m) => m.ai).map((m) => m.id);
      const work = async () => { for (let id = queue.shift(); id; id = queue.shift()) await gradeOne(id); };
      await Promise.all([work(), work(), work()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("failed");
    }
  }, [gradeOne, keys, mock.slug]);

  const end = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const atZero = Date.now() >= endsAt;
    close(idx);
    if (last) void finish();
    else if (atZero) setPhase("timeup");
    else open(idx + 1);
    window.scrollTo({ top: 0 });
    setTimeout(() => (closing.current = false), 300);
  }, [close, endsAt, finish, idx, last, open]);

  useEffect(() => {
    if (phase !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);
  useEffect(() => { if (phase === "running" && endsAt > 0 && now >= endsAt) end(); }, [end, endsAt, now, phase]);

  function start() {
    for (const k of keys) writeStore(k, null);
    ref.current = {};
    setAnswers({});
    setRecordings({});
    open(0);
  }
  function resume() {
    const stored = keys.map(readStore);
    const a: Answers = Object.assign({}, ...stored.map((s) => s?.answers ?? {}));
    ref.current = a;
    setAnswers(a);
    const i = resumeIndex(stored);
    if (i < 0) return start();
    const s = stored[i], ph = phaseOnLoad(s, Date.now());
    if (ph === "fresh" || !s) return open(i);
    setIdx(i);
    setEndsAt(s.deadline);
    setNow(Date.now());
    setPhase(ph === "expired-away" ? "away" : "running");
  }

  if (phase === "loading" || phase === "intro" || phase === "resume")
    return (
      <div className={CARD}>
        <p className="font-semibold text-almi-ink">{mock.title}</p>
        <p className="mt-1 text-sm text-almi-text" lang={L.toLowerCase()}>{mock.setting}</p>
        <ul className="mt-4 space-y-2 text-sm text-almi-text">
          <li><b>{PART_NAME.speaking[L]}</b> · about {MINUTES.speaking} minutes · {mock.speaking.length} tasks. A recorded examiner speaks to you; you answer aloud. You can record yourself: the recording stays on this device.</li>
          <li><b>{PART_NAME.listening[L]}</b> · about {MINUTES.listening} minutes · {mock.listening.reduce((n, b) => n + b.items.length, 0)} questions in {mock.listening.length} blocks. You can play each recording twice at most.</li>
          <li><b>{PART_NAME.written[L]}</b> · {MINUTES.written} minutes on one clock · {mock.written.length} modules, {mock.written.reduce((n, m) => n + m.tasks.length, 0)} tasks.</li>
        </ul>
        <p className="mt-3 text-sm text-almi-text">
          Between speaking and listening there is one step that is not in the real test: you type what you said, with no clock, so the AI feedback has something to read. It judges your words, not your pronunciation.
        </p>
        <p className="mt-2 text-sm text-almi-text">
          Each part has its own clock. At 0:00 the part locks and what you answered is kept. The clock keeps running if you reload or leave; if it ran out while you were away, you choose whether to submit what you had or start that part again. Nothing is marked until the end.
        </p>
        {phase === "resume" ? (
          <div className="mt-5 rounded-xl border-2 border-almi-coral p-4" role="alert">
            <p className="text-sm font-semibold text-almi-ink">You have an unfinished attempt at this mock.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button type="button" onClick={resume} className={PRIMARY}>{RESUME_MOCK}</button>
              <button type="button" onClick={start} className={SECONDARY}>{START_NEW_MOCK}</button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={start} disabled={phase === "loading"} className={`mt-5 ${PRIMARY}`}>{phase === "loading" ? "Loading the clock…" : "Start the mock"}</button>
        )}
      </div>
    );

  if (phase === "done" && result)
    return <Review mock={mock} examSlug={examSlug} weights={weights} {...result} ai={ai} answers={answers} recordings={recordings} retry={gradeOne} />;

  const locked = phase !== "running";
  const left = phase === "running" ? secondsLeft(endsAt, now) : 0;
  return (
    <div ref={shell} className="bg-almi-bg [&:fullscreen]:overflow-y-auto [&:fullscreen]:p-6">
      <div className="sticky top-[7.25rem] z-10 mb-5 [:fullscreen_&]:top-0 flex items-center justify-between gap-3 rounded-xl border border-almi-bg-peach bg-almi-paper/95 px-4 py-3 backdrop-blur">
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{PART_NAME[part][L]}{part === "typing" ? "" : ` · ${PART_NAME[part].en}`}</p>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void shell.current?.requestFullscreen?.().catch(() => {}); }} className="hidden rounded-full border border-almi-bg-peach px-3 py-1 text-xs font-medium text-almi-text hover:border-almi-coral md:inline-block">Full screen</button>
          <span role="timer" aria-label="Time left in this part" className="whitespace-nowrap font-mono text-lg font-semibold text-almi-ink">{locked ? (phase === "away" ? "0:00" : "Part closed") : part === "typing" ? "No clock" : clock(left)}</span>
        </div>
      </div>

      {phase === "timeup" ? (
        <div className="mb-5 rounded-2xl border-2 border-almi-coral bg-almi-paper p-5" role="alert">
          <p className="font-semibold text-almi-ink">{TIME_UP_COPY}</p>
          <p className="mt-1 text-sm text-almi-text">What you answered is kept.</p>
          <button type="button" onClick={() => open(idx + 1)} className={`mt-4 ${PRIMARY}`}>Next: {PART_NAME[PARTS[idx + 1]].en}</button>
        </div>
      ) : null}
      {phase === "away" ? (
        <div className="mb-5 rounded-2xl border-2 border-almi-coral bg-almi-paper p-5" role="alert">
          <p className="font-semibold text-almi-ink">{AWAY_COPY}</p>
          <p className="mt-1 text-sm text-almi-text">Nothing was submitted. What you had answered is still here.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => { close(idx); if (last) void finish(); else setPhase("timeup"); }} className={PRIMARY}>{SUBMIT_WHAT_I_HAD}</button>
            <button type="button" onClick={() => open(idx, true)} className={SECONDARY}>{START_AGAIN}</button>
          </div>
        </div>
      ) : null}
      {phase === "marking" ? <p className={CARD} role="status">Marking your mock…</p> : null}
      {phase === "failed" ? (
        <div className="rounded-2xl border-2 border-almi-coral bg-almi-paper p-5" role="alert">
          <p className="text-sm text-almi-ink">{error}</p>
          <button type="button" onClick={() => void finish()} className={`mt-4 ${PRIMARY}`}>Try again</button>
        </div>
      ) : null}

      {phase === "marking" || phase === "failed" ? null : (
        <>
          {part === "speaking" ? <Speaking key={endsAt} mock={mock} answers={answers} set={set} locked={locked} onRecording={(id, url) => setRecordings((r) => ({ ...r, [id]: url }))} recordings={recordings} /> : null}
          {part === "typing" ? <Typing mock={mock} answers={answers} set={set} recordings={recordings} locked={locked} /> : null}
          {part === "listening" ? <Listening key={endsAt} blocks={mock.listening} L={L} answers={answers} set={set} locked={locked} /> : null}
          {part === "written" ? <Written mock={mock} answers={answers} set={set} locked={locked} /> : null}
          {phase === "running" ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-almi-text-muted">{last ? "This ends the mock and marks it." : "You cannot come back to this part."}</p>
              <button type="button" onClick={end} className={PRIMARY}>{last ? "Finish and mark the mock" : part === "speaking" ? "End the speaking part" : `Continue to ${PART_NAME[PARTS[idx + 1]].en.toLowerCase()}`}</button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

/* ── one recorded clip, at most N plays ─────────────────────────────────────────────────────────────────────────── */
function Clip({ src, played, limit, onPlay, onEnded, busy, setBusy, locked, label }: { src: string; played: number; limit: number; onPlay: () => void; onEnded?: () => void; busy: string | null; setBusy: (v: string | null) => void; locked: boolean; label: string }) {
  const el = useRef<HTMLAudioElement | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => { if (locked) el.current?.pause(); }, [locked]);
  useEffect(() => () => el.current?.pause(), []);
  const left = limit - played;
  const on = busy === src;
  async function play() {
    if (!el.current) return;
    setBad(false);
    setBusy(src);
    try {
      el.current.currentTime = 0;
      await el.current.play();
      onPlay(); // a play counts only when the sound really started
    } catch {
      setBusy(null);
      setBad(true);
    }
  }
  return (
    <div>
      <audio ref={el} src={src} preload="none" onEnded={() => { setBusy(null); onEnded?.(); }} onPause={() => setBusy(null)} />
      <button type="button" onClick={() => void play()} disabled={locked || left <= 0 || Boolean(busy)} className={SECONDARY}>
        {on ? "Playing…" : left <= 0 ? "Played" : `▶ ${label}`}{Number.isFinite(limit) && !on && left > 0 ? ` (${left} left)` : ""}
      </button>
      {bad ? <p className="mt-1 text-xs text-almi-coral-deep" role="alert">The sound did not start. It was not counted; press play again.</p> : null}
    </div>
  );
}

/* ── speaking ───────────────────────────────────────────────────────────────────────────────────────────────────── */
const TYPE_NAME: Record<SpeakClient["type"], string> = {
  picture_sequence: "Tell the story in the pictures", react_to_person: "React to the person in front of you", picture_topic: "Talk about the picture and yourself",
  phone_call: "Make a phone call", open_questions: "Answer questions about yourself", discussion: "Give your opinion",
};
function Pictures({ t, L }: { t: SpeakClient; L: "DE" | "FR" }) {
  if (!t.pictures.length) return null;
  const word = L === "DE" ? "Bild" : "Image";
  return (
    <div className={`mt-3 grid gap-3 ${t.pictures.length > 1 ? "grid-cols-2" : "max-w-md"}`}>
      {t.pictures.map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- small static SVG drawings, nothing to optimise
        <img key={p} src={p} alt={`${word} ${i + 1}`} className="w-full rounded-xl border border-almi-bg-peach bg-white" />
      ))}
    </div>
  );
}
function Speaking({ mock, answers, set, locked, recordings, onRecording }: { mock: FideMockClient; answers: Answers; set: (k: string, v: string) => void; locked: boolean; recordings: Record<string, string>; onRecording: (id: string, url: string) => void }) {
  const firstOpen = mock.speaking.findIndex((t) => Number(answers[`turn:${t.id}`] ?? 0) < t.turns.length);
  const [at, setAt] = useState(firstOpen < 0 ? mock.speaking.length - 1 : firstOpen);
  const t = mock.speaking[at];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Speaking tasks">
        {mock.speaking.map((x, i) => (
          <button key={x.id} type="button" onClick={() => setAt(i)} disabled={locked} aria-current={i === at ? "step" : undefined} className={`h-11 w-11 rounded-full border text-sm font-semibold ${i === at ? "border-almi-coral bg-almi-coral text-almi-ink" : "border-almi-bg-peach text-almi-ink hover:border-almi-coral"}`}>{i + 1}</button>
        ))}
      </div>
      <SpeakTask key={t.id} t={t} L={mock.language} turn={Number(answers[`turn:${t.id}`] ?? 0)} setTurn={(n) => set(`turn:${t.id}`, String(n))} locked={locked} recording={recordings[t.id]} onRecording={(u) => onRecording(t.id, u)} />
      {at < mock.speaking.length - 1 ? <button type="button" onClick={() => setAt(at + 1)} disabled={locked} className={SECONDARY}>Next speaking task →</button> : null}
    </div>
  );
}
function SpeakTask({ t, L, turn, setTurn, locked, recording, onRecording }: { t: SpeakClient; L: "DE" | "FR"; turn: number; setTurn: (n: number) => void; locked: boolean; recording?: string; onRecording: (url: string) => void }) {
  const mic = useMicRecorder(300);
  const [busy, setBusy] = useState<string | null>(null);
  const [plays, setPlays] = useState<Record<number, number>>({});
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const { recording: rec, state, stop } = mic;
  const given = useRef(onRecording);
  given.current = onRecording;
  useEffect(() => { if (rec) given.current(URL.createObjectURL(rec.blob)); }, [rec]);
  useEffect(() => { if (locked && state === "recording") stop(); }, [locked, state, stop]);
  const speak = useCallback((i: number) => { beep(); setNow(Date.now()); setUntil(Date.now() + t.turns[i].seconds * 1000); }, [t.turns]);
  const leftNow = until === null ? null : Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (until === null) return;
    const id = setInterval(() => { setNow(Date.now()); if (Date.now() >= until) { clearInterval(id); beep(); } }, 250);
    return () => clearInterval(id);
  }, [until]);
  const cur = t.turns[turn];
  const talk = t.turns.length > 1 || Boolean(t.turns[0].audio);
  return (
    <section className={CARD}>
      <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{TYPE_NAME[t.type]} · {t.level}</p>
      {t.topic ? <h2 className="mt-1 text-lg font-semibold text-almi-ink" lang={L.toLowerCase()}>{t.topic}</h2> : null}
      {t.instruction ? <p className="mt-2 text-base text-almi-ink" lang={L.toLowerCase()}>{t.instruction}</p> : null}
      {t.roleCard ? <p className="mt-3 rounded-xl border-2 border-almi-accent/50 bg-almi-bg p-4 text-base text-almi-ink" lang={L.toLowerCase()}>{t.roleCard}</p> : null}
      <Pictures t={t} L={L} />
      <div className="mt-4 rounded-xl bg-almi-bg p-4">
        {talk ? <p className="text-sm font-medium text-almi-ink">{turn >= t.turns.length ? "The conversation is over." : `Line ${turn + 1} of ${t.turns.length}`}</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {cur?.audio ? <Clip key={cur.audio} src={cur.audio} played={plays[turn] ?? 0} limit={Infinity} onPlay={() => { setUntil(null); setPlays((p) => ({ ...p, [turn]: (p[turn] ?? 0) + 1 })); }} onEnded={() => speak(turn)} busy={busy} setBusy={setBusy} locked={locked} label={plays[turn] ? "Ask the person to repeat" : "Hear the person"} /> : null}
          {cur && !cur.audio ? <button type="button" onClick={() => speak(turn)} disabled={locked || until !== null} className={SECONDARY}>Start speaking</button> : null}
          {leftNow !== null ? <span role="timer" aria-label="Time for this answer" className="font-mono text-lg font-semibold text-almi-ink">{leftNow ? `Speak now · ${clock(leftNow)}` : "Finish your sentence"}</span> : null}
          {cur && (until !== null || plays[turn]) ? <button type="button" onClick={() => { setUntil(null); setTurn(turn + 1); }} disabled={locked || Boolean(busy)} className={SECONDARY}>{turn + 1 < t.turns.length ? "I have answered: next line" : "I have answered"}</button> : null}
        </div>
        <p className="mt-2 text-xs text-almi-text-muted">The time per answer is practice guidance; the real examiner keeps the whole conversation to about 15 minutes.</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {state === "recording" ? <button type="button" onClick={stop} className={SECONDARY}>■ Stop recording ({clock(mic.secondsLeft)} left)</button> : <button type="button" onClick={() => void mic.start()} disabled={locked || state === "requesting"} className={SECONDARY}>● {recording ? "Record this task again" : "Record yourself"}</button>}
        {recording && state !== "recording" ? <span className="text-xs text-almi-text-muted">Recorded. You can listen to it in the next step. It stays on this device.</span> : null}
      </div>
      {mic.error ? <p className="mt-2 text-xs text-almi-coral-deep" role="alert">{mic.error} You can go on without a recording.</p> : null}
    </section>
  );
}
function Typing({ mock, answers, set, recordings, locked }: { mock: FideMockClient; answers: Answers; set: (k: string, v: string) => void; recordings: Record<string, string>; locked: boolean }) {
  return (
    <div className="space-y-4">
      <p className={`${CARD} text-sm text-almi-text`}>This step is not in the real test and has no clock. Type what you said, as you said it, so the AI can give feedback on your words. You can leave a task empty, but the oral estimate needs at least one typed task; empty ones count as no answer.</p>
      {mock.speaking.map((t, n) => (
        <section key={t.id} className={CARD}>
          <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{n + 1} · {TYPE_NAME[t.type]}</p>
          {t.topic ? <h2 className="mt-1 text-base font-semibold text-almi-ink" lang={mock.language.toLowerCase()}>{t.topic}</h2> : null}
          {recordings[t.id] ? <audio controls src={recordings[t.id]} className="mt-2 w-full max-w-md" /> : null}
          {t.turns.map((_, i) => {
            const k = `say:${t.id}|${i}`;
            return (
              <label key={k} className="mt-3 block text-sm font-medium text-almi-ink">
                {t.turns.length > 1 ? `Your answer to line ${i + 1}` : "What you said"}
                <textarea value={answers[k] ?? ""} onChange={(e) => set(k, e.target.value)} disabled={locked} rows={t.turns.length > 1 ? 2 : 5} lang={mock.language.toLowerCase()} spellCheck={false} className={FIELD} />
                <span className="text-xs font-normal text-almi-text-muted">{countWords(answers[k] ?? "")} words</span>
              </label>
            );
          })}
        </section>
      ))}
    </div>
  );
}

/* ── listening ──────────────────────────────────────────────────────────────────────────────────────────────────── */
function Listening({ blocks, L, answers, set, locked }: { blocks: ListenBlockClient[]; L: "DE" | "FR"; answers: Answers; set: (k: string, v: string) => void; locked: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      {blocks.map((b, n) => (
        <section key={b.id} className={CARD}>
          <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">Block {n + 1} · {b.level}</p>
          <h2 className="mt-1 text-lg font-semibold text-almi-ink" lang={L.toLowerCase()}>{b.situation}</h2>
          {b.items.map((i) => {
            const played = Number(answers[`play:${i.id}`] ?? 0);
            return (
              <fieldset key={i.id} className="mt-5 border-t border-almi-bg-peach pt-4">
                <legend className="sr-only">{i.question}</legend>
                <div className="flex flex-wrap items-center gap-3">
                  <Clip src={i.audio} played={played} limit={MAX_PLAYS} onPlay={() => set(`play:${i.id}`, String(played + 1))} busy={busy} setBusy={setBusy} locked={locked} label="Play" />
                  <p className="min-w-0 flex-1 basis-60 text-base font-medium text-almi-ink" lang={L.toLowerCase()}>{i.number}. {i.question}</p>
                </div>
                {i.options ? <PictureOptions item={i} L={L} value={answers[i.id]} onPick={(v) => set(i.id, v)} locked={locked} /> : (
                  <label className="mt-3 block text-sm text-almi-text">
                    In the real test you answer aloud. Type your short answer here.
                    <input value={answers[i.id] ?? ""} onChange={(e) => set(i.id, e.target.value)} disabled={locked} lang={L.toLowerCase()} autoComplete="off" spellCheck={false} className={FIELD} />
                  </label>
                )}
              </fieldset>
            );
          })}
        </section>
      ))}
    </div>
  );
}
function PictureOptions({ item, L, value, onPick, locked, right, captions }: { item: ListenClient; L: "DE" | "FR"; value?: string; onPick?: (v: string) => void; locked: boolean; right?: string; captions?: Record<string, string> }) {
  return (
    <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
      {item.options!.map((o) => {
        const chosen = value === o.label;
        const ring = right ? (o.label === right ? "border-almi-teal" : chosen ? "border-almi-coral" : "border-almi-bg-peach") : chosen ? "border-almi-coral" : "border-almi-bg-peach";
        return (
          <label key={o.label} className={`block cursor-pointer rounded-xl border-2 ${ring} bg-white p-1.5 ${locked ? "cursor-default" : "hover:border-almi-coral"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- small static SVG drawings, nothing to optimise */}
            <img src={o.picture} alt={captions?.[o.label] ?? `${L === "DE" ? "Bild" : "Image"} ${o.label}`} className="w-full rounded-lg" />
            <span className="mt-1 flex items-center gap-2 text-sm font-semibold text-black">
              {onPick ? <input type="radio" name={item.id} value={o.label} checked={chosen} onChange={() => onPick(o.label)} disabled={locked} className="h-4 w-4" /> : null}
              {o.label}{right === o.label ? " ✓" : right && chosen ? " ✗ your answer" : ""}
            </span>
            {captions ? <span className="block text-xs text-neutral-700" lang={L.toLowerCase()}>{captions[o.label]}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

/* ── reading and writing ────────────────────────────────────────────────────────────────────────────────────────── */
const TEXT_BOX = "mt-3 whitespace-pre-line rounded-xl border border-almi-bg-peach bg-almi-bg p-4 text-base leading-relaxed text-almi-ink";
const HOW: Record<string, string> = {
  T1: "Read the announcement and complete the message.",
  T3: "In the real test you underline the information. Here, copy the words from the text.",
  T5: "Complete the list with information from the two ads.",
  T7: "Complete the list with information from the two ads.",
  T6: "Answer the message. Write something about every point.",
  T8: "Answer the message. Write something about every point.",
  T9: "Two of the three sentences are right. Choose the one that is NOT right.",
  T10: "Write the letter or e-mail. Write something about every point.",
  T12: "Answer the message. Write something about every point.",
};
function Written({ mock, answers, set, locked }: { mock: FideMockClient; answers: Answers; set: (k: string, v: string) => void; locked: boolean }) {
  return (
    <div className="space-y-8">
      {mock.written.map((m) => (
        <div key={m.module} className="space-y-4">
          <h2 className="text-lg font-semibold text-almi-ink">{mock.language === "DE" ? "Modul" : "Module"} {m.module.replace(/^M/, "")} <span className="text-sm font-normal text-almi-text-muted">· {m.level} · {m.weight}% of the written result</span></h2>
          {m.tasks.map((t) => <WrittenTask key={t.id} t={t} L={mock.language} answers={answers} set={set} locked={locked} />)}
        </div>
      ))}
    </div>
  );
}
function WrittenTask({ t, L, answers, set, locked }: { t: WrittenClient; L: "DE" | "FR"; answers: Answers; set: (k: string, v: string) => void; locked: boolean }) {
  const lang = L.toLowerCase();
  const line = (k: string, label: string, wide = false) => (
    <label key={k} className={`block text-sm font-medium text-almi-ink ${wide ? "sm:col-span-2" : ""}`}>
      <span lang={lang}>{label}</span>
      <input value={answers[k] ?? ""} onChange={(e) => set(k, e.target.value)} disabled={locked} lang={lang} autoComplete="off" spellCheck={false} className={FIELD} />
    </label>
  );
  const choice = (id: string, text: string, options: { label: string; text: string }[]) => (
    <fieldset key={id} className="mt-4">
      <p className={TEXT_BOX} lang={lang}>{text}</p>
      <legend className="sr-only">{t.task}</legend>
      {options.map((o) => (
        <label key={o.label} className={`mt-2 flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border px-4 py-2.5 text-base text-almi-ink ${answers[id] === o.label ? "border-almi-coral bg-almi-coral/10" : "border-almi-bg-peach"}`}>
          <input type="radio" name={id} checked={answers[id] === o.label} onChange={() => set(id, o.label)} disabled={locked} className="mt-1 h-4 w-4" />
          <span lang={lang}><b>{o.label}</b> {o.text}</span>
        </label>
      ))}
    </fieldset>
  );
  return (
    <section className={CARD}>
      <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{L === "DE" ? "Aufgabe" : "Tâche"} {t.task.replace(/^T/, "")}</p>
      {t.title ? <h3 className="mt-1 text-base font-semibold text-almi-ink" lang={lang}>{t.title}</h3> : null}
      {t.instruction ? <p className="mt-1 text-base text-almi-ink" lang={lang}>{t.instruction}</p> : null}
      {HOW[t.task] ? <p className="mt-1 text-sm text-almi-text-muted">{HOW[t.task]}</p> : null}
      {t.text ? <p className={TEXT_BOX} lang={lang}>{t.text}</p> : null}
      {t.frame ? <p className={TEXT_BOX} lang={lang}>{t.frame}</p> : null}
      {t.ads ? <div className="grid gap-3 sm:grid-cols-2">{t.ads.map((a) => <p key={a} className={TEXT_BOX} lang={lang}>{a}</p>)}</div> : null}
      {t.gaps ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{t.gaps.map((g) => line(g.id, g.prompt))}</div> : null}
      {t.fields ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{t.fields.map((f, i) => line(`${t.id}|${i}`, f))}</div> : null}
      {t.additions ? <div className="mt-4 grid gap-3">{t.additions.map((f, i) => line(`${t.id}|add${i}`, f, true))}</div> : null}
      {t.example ? (
        <div className="mt-3 rounded-xl border border-dashed border-almi-bg-peach p-4 text-sm text-almi-text" lang={lang}>
          <p className="font-semibold">{L === "DE" ? "Beispiel" : "Exemple"}</p>
          <p className="mt-1">{t.example.text}</p>
          {t.example.statements.map((s) => <p key={s.label} className={s.label === t.example!.answer ? "font-semibold text-almi-ink" : ""}>{s.label} {s.text}{s.label === t.example!.answer ? " ✓" : ""}</p>)}
        </div>
      ) : null}
      {t.choices?.map((c) => choice(c.id, c.text, c.options))}
      {t.points ? <ul className="mt-3 list-disc space-y-1 pl-5 text-base text-almi-ink" lang={lang}>{t.points.map((p) => <li key={p}>{p}</li>)}</ul> : null}
      {t.free ? (
        <label className="mt-3 block text-sm font-medium text-almi-ink">
          Your text
          <textarea value={answers[t.id] ?? ""} onChange={(e) => set(t.id, e.target.value)} disabled={locked} rows={8} lang={lang} spellCheck={false} className={FIELD} />
          <span className="text-xs font-normal text-almi-text-muted" aria-live="polite">{countWords(answers[t.id] ?? "")} words · the fide handbook sets no word limit; cover every point</span>
        </label>
      ) : null}
    </section>
  );
}

/* ── the result ─────────────────────────────────────────────────────────────────────────────────────────────────── */
const SKILL_NAME: Record<FideSkill, string> = { SPEAKING: "Speaking", LISTENING: "Listening", READING: "Reading", WRITING: "Writing" };
const BAND_NAME: Record<string, string> = { CLEAR: "Clear", BORDERLINE: "Borderline", BELOW: "Not yet at the level" };

function Review({ mock, examSlug, weights, marks, reveal, ai, answers, recordings, retry }: { mock: FideMockClient; examSlug: string; weights: Record<string, number>; marks: FideMark[]; reveal: FideReveal; ai: Record<string, Ai>; answers: Answers; recordings: Record<string, string>; retry: (id: string) => void }) {
  const L = mock.language, lang = L.toLowerCase();
  const lines = new Map(reveal.lines.map((l) => [l.id, l]));
  const speakingTyped = mock.speaking.some((t) => ai[t.id]?.status === "graded");
  // nothing written counts as no points; an untyped speaking task counts as no points only if another one was typed
  const bands: Record<string, string | undefined> = Object.fromEntries(marks.filter((m) => m.ai).map((m) => {
    const a = ai[m.id];
    if (a?.status === "graded") return [m.id, a.feedback.band];
    if (a?.status === "empty" || a?.status === "short") return [m.id, m.unit === "speaking" && !speakingTyped ? undefined : "BELOW"];
    return [m.id, undefined];
  }));
  const r = fideResult(mock.route, weights, marks, bands);
  const waiting = marks.some((m) => m.ai && (!ai[m.id] || ai[m.id].status === "waiting"));
  const typed = Object.keys(answers).some((k) => k.startsWith("say:") && countWords(answers[k]) > 0);
  const why = (oral: boolean) => (oral && !typed ? "no estimate: you typed no speaking answer" : waiting ? "waiting for the AI feedback…" : "no estimate: some AI feedback is missing");
  const level = ({ title, x, formula }: { title: string; x?: { pct: number; level: string }; formula: string }) => (
    <div className="rounded-2xl border border-almi-bg-peach bg-almi-bg p-5">
      <p className="text-sm font-semibold text-almi-text">{title}</p>
      <p className="mt-1 text-3xl font-semibold text-almi-ink">{x ? x.level : "—"}</p>
      <p className="mt-1 text-sm text-almi-text">{x ? `${x.pct}% · ${formula}` : why(title.startsWith("Oral"))}</p>
    </div>
  );
  const right = ({ id, given }: { id: string; given?: string }) => {
    const l = lines.get(id);
    if (!l) return null;
    const mark = l.correct === "full" ? "✓" : l.correct === "half" ? "½" : l.correct === "no" ? "✗" : "";
    return (
      <div className="mt-2 text-sm text-almi-text">
        <p>{given !== undefined ? <>You: <span lang={lang}>{given || "no answer"}</span> {mark} · </> : null}Right: <b lang={lang}>{l.right}</b></p>
        {l.reason ? <p>{l.reason}</p> : null}
        {l.evidence ? <p className="text-almi-text-muted" lang={lang}>“{l.evidence}”</p> : null}
      </div>
    );
  };
  const fb = ({ id }: { id: string }) => {
    const a = ai[id];
    if (!a || a.status === "waiting") return <p className="mt-3 text-sm text-almi-text-muted" role="status">Waiting for the AI feedback…</p>;
    if (a.status === "empty") return <p className="mt-3 text-sm text-almi-text">No answer, so no feedback. The model answer shows one way to do it.</p>;
    if (a.status === "short") return <p className="mt-3 text-sm text-almi-text">Too short to mark.</p>;
    if (a.status === "unavailable" || a.status === "error")
      return <div className="mt-3 text-sm text-almi-text" role="alert"><p>{a.status === "error" ? a.message : "AI feedback is not available right now."} Compare your answer with the model.</p><button type="button" onClick={() => retry(id)} className={`mt-2 ${SECONDARY}`}>Try again</button></div>;
    const f = a.feedback;
    return (
      <div className="mt-3 rounded-xl bg-almi-bg p-4 text-sm text-almi-text">
        <p className="font-semibold text-almi-ink">AI estimate: {BAND_NAME[f.band] ?? f.band}</p>
        <p className="mt-1">{f.summary}</p>
        {f.strengths?.length ? <ul className="mt-2 list-disc pl-5">{f.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : null}
        {f.improvements?.length ? <><p className="mt-2 font-medium text-almi-ink">To improve</p><ul className="list-disc pl-5">{f.improvements.map((s) => <li key={s}>{s}</li>)}</ul></> : null}
      </div>
    );
  };
  const model = ({ id }: { id: string }) => {
    const ms = reveal.models[id];
    if (!ms) return null;
    return (
      <details className="mt-3 rounded-xl border border-almi-bg-peach p-4">
        <summary className="cursor-pointer text-sm font-semibold text-almi-ink">Model answer</summary>
        {ms.map((m, i) => (
          <div key={i} className="mt-3 text-sm text-almi-text" lang={lang}>
            {m.examiner ? <p className="text-almi-text-muted">{m.examiner}</p> : null}
            <p className="whitespace-pre-line text-almi-ink">{m.text}</p>
            {m.audio ? <audio controls preload="none" src={m.audio} className="mt-1 w-full max-w-sm" /> : null}
          </div>
        ))}
      </details>
    );
  };
  const pts = (ids: string[]) => { const ms = marks.filter((m) => ids.includes(m.id) && !m.ai); return ms.length ? `${ms.reduce((n, m) => n + m.points, 0)}/${ms.reduce((n, m) => n + m.max, 0)} points` : ""; };
  return (
    <div className="space-y-6">
      <section className={CARD}>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{ESTIMATE_LABEL}</p>
        <h2 className="mt-1 text-xl font-semibold text-almi-ink">Two levels, like the fide language passport</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {level({ title: "Oral level (speaking + listening)", x: r.oral, formula: "speaking two thirds, listening one third" })}
          {level({ title: "Written level (reading + writing)", x: r.written, formula: "the three modules by weight" })}
        </div>
        <h3 className="mt-5 text-sm font-semibold text-almi-ink">What to practise (our own bands; fide gives no result per skill)</h3>
        <ul className="mt-2 grid gap-2 text-sm text-almi-text sm:grid-cols-2">
          {(Object.keys(SKILL_NAME) as FideSkill[]).map((s) => { const v = r.skills[s]; return <li key={s} className="flex justify-between rounded-xl bg-almi-bg px-4 py-2"><span>{SKILL_NAME[s]}</span><b className="text-almi-ink">{v === undefined ? "—" : `${skillBand(v)} · ${Math.round(v * 100)}%`}</b></li>; })}
        </ul>
        <p className="mt-4 text-xs text-almi-text-muted">{FIDE_ESTIMATE_NOTE} <a href={HANDBOOK_URL} target="_blank" rel="noopener noreferrer" className="underline">Read the handbook</a>.</p>
      </section>

      <h2 className="text-lg font-semibold text-almi-ink">{PART_NAME.speaking[L]}</h2>
      {mock.speaking.map((t, n) => (
        <section key={t.id} className={CARD}>
          <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{n + 1} · {TYPE_NAME[t.type]}</p>
          {t.topic || t.roleCard ? <p className="mt-1 text-base font-medium text-almi-ink" lang={lang}>{t.topic ?? t.roleCard}</p> : null}
          <Pictures t={t} L={L} />
          {recordings[t.id] ? <audio controls src={recordings[t.id]} className="mt-3 w-full max-w-md" aria-label="Your recording" /> : null}
          {t.turns.map((_, i) => answers[`say:${t.id}|${i}`] ? <p key={i} className="mt-2 text-sm text-almi-text">You{t.turns.length > 1 ? ` (${i + 1})` : ""}: <span lang={lang}>{answers[`say:${t.id}|${i}`]}</span></p> : null)}
          {fb({ id: t.id })}
          {model({ id: t.id })}
        </section>
      ))}

      <h2 className="text-lg font-semibold text-almi-ink">{PART_NAME.listening[L]}</h2>
      {mock.listening.map((b) => (
        <section key={b.id} className={CARD}>
          <h3 className="text-base font-semibold text-almi-ink" lang={lang}>{b.situation}</h3>
          {b.items.map((i) => (
            <div key={i.id} className="mt-4 border-t border-almi-bg-peach pt-4">
              <p className="text-base font-medium text-almi-ink" lang={lang}>{i.number}. {i.question}</p>
              <audio controls preload="none" src={i.audio} className="mt-2 w-full max-w-sm" />
              {i.options ? <PictureOptions item={i} L={L} value={answers[i.id]} locked right={lines.get(i.id)?.right} captions={reveal.captions[i.id]} /> : null}
              {right({ id: i.id, given: answers[i.id] ?? "" })}
              <details className="mt-2 text-sm"><summary className="cursor-pointer font-semibold text-almi-ink">Transcript</summary><p className="mt-1 whitespace-pre-line text-almi-text" lang={lang}>{reveal.transcripts[i.id]}</p></details>
            </div>
          ))}
          {b.items.some((i) => !i.options) ? fb({ id: b.id }) : null}
        </section>
      ))}

      <h2 className="text-lg font-semibold text-almi-ink">{PART_NAME.written[L]}</h2>
      {mock.written.flatMap((m) => m.tasks).map((t) => {
        const got = pts([t.id, `${t.id}|form`]);
        return (
          <section key={t.id} className={CARD}>
            <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">{L === "DE" ? "Aufgabe" : "Tâche"} {t.task.replace(/^T/, "")}{got ? ` · ${got}` : ""}</p>
            {t.text ? <p className={TEXT_BOX} lang={lang}>{t.text}</p> : null}
            {t.ads?.map((a) => <p key={a} className={TEXT_BOX} lang={lang}>{a}</p>)}
            {t.gaps?.map((g) => <div key={g.id} className="mt-3"><p className="text-sm font-medium text-almi-ink" lang={lang}>{g.prompt}</p>{right({ id: g.id, given: answers[g.id] ?? "" })}</div>)}
            {t.fields?.map((f, i) => <p key={f} className="mt-2 text-sm text-almi-text"><span lang={lang}>{f}: {answers[`${t.id}|${i}`] || "—"}</span></p>)}
            {t.additions?.map((f, i) => <p key={f} className="mt-2 text-sm text-almi-text"><span lang={lang}>{f} {answers[`${t.id}|add${i}`] || "—"}</span></p>)}
            {t.choices?.map((c) => (
              <div key={c.id} className="mt-3"><p className={TEXT_BOX} lang={lang}>{c.text}</p>{c.options.map((o) => <p key={o.label} className={`mt-1 text-sm ${lines.get(c.id)?.right === o.label ? "font-semibold text-almi-ink" : "text-almi-text"}`} lang={lang}>{o.label} {o.text}</p>)}{right({ id: c.id, given: answers[c.id] ?? "" })}</div>
            ))}
            {t.free ? <p className="mt-3 whitespace-pre-line text-sm text-almi-text" lang={lang}>{answers[t.id] || "—"}</p> : null}
            {t.free || t.additions ? fb({ id: t.id }) : null}
            {model({ id: t.id })}
          </section>
        );
      })}
      <a href={`/practice/${examSlug}/mock`} className={`inline-block ${PRIMARY}`}>All mock exams</a>
    </div>
  );
}
