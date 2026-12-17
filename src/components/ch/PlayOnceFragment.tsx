"use client";

// RR-447 · the mock's listening player. Press Start: a short reading time (the questions are on screen),
// then the fragment plays ONCE. There is no <audio controls> element, so there is no replay, seek, pause or speed
// control. Its state lives in the runner, so it never resets during the mock. Only one fragment runs at a time.
// The transcript is not here: it arrives with the marked reply, after the mock.
import { useEffect, useRef, useState } from "react";
import { mayPlay, mayPress, nextPlayState, type PlayEvent, type PlayState } from "@/lib/ch/play-once";

export function PlayOnceFragment({
  src,
  readSeconds,
  state,
  onState,
  otherBusy,
}: {
  src: string;
  readSeconds: number;
  state: PlayState;
  onState: (s: PlayState) => void;
  otherBusy: boolean;
}) {
  const live = useRef<PlayState>(state);
  live.current = state;
  const audio = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [left, setLeft] = useState(readSeconds);
  const [progress, setProgress] = useState(0);

  // leaving the section stops the sound and the reading clock
  useEffect(
    () => () => {
      audio.current?.pause();
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  const step = (e: PlayEvent) => {
    live.current = nextPlayState(live.current, e);
    onState(live.current);
  };

  function play() {
    if (!mayPlay(live.current)) return;
    const a = new Audio(src);
    audio.current = a;
    a.addEventListener("playing", () => step("started"), { once: true });
    a.addEventListener("ended", () => step("ended"), { once: true });
    a.addEventListener("error", () => step("failed"), { once: true });
    a.addEventListener("timeupdate", () => setProgress(a.duration ? a.currentTime / a.duration : 0));
    a.play().catch(() => step("failed"));
  }

  function press() {
    if (!mayPress(live.current) || otherBusy) return;
    step("press");
    const until = Date.now() + readSeconds * 1000;
    setLeft(readSeconds);
    timer.current = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        if (timer.current) clearInterval(timer.current);
        step("readDone");
        play();
      }
    }, 250);
  }

  const label =
    state === "ready"
      ? `▶ Start (${readSeconds} s reading time, then it plays once)`
      : state === "reading"
        ? `Read the questions · the fragment starts in ${left} s`
        : state === "starting"
          ? "Starting…"
          : state === "playing"
            ? "Playing…"
            : "Played";
  return (
    <div className="mb-3 space-y-2">
      <button
        type="button"
        onClick={press}
        disabled={state !== "ready" || otherBusy}
        className="min-h-[40px] rounded-full border border-almi-coral px-4 text-sm font-semibold text-almi-ink disabled:opacity-60"
      >
        {label}
      </button>
      {state === "ready" && otherBusy ? <p className="text-xs text-almi-text-muted">Another fragment is running.</p> : null}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-almi-bg-peach" aria-hidden>
        <div className="h-full bg-almi-coral" style={{ width: `${Math.round((state === "played" ? 1 : progress) * 100)}%` }} />
      </div>
      <span className="sr-only" aria-live="polite">{state === "played" ? "This fragment has been played. It plays once." : ""}</span>
    </div>
  );
}
