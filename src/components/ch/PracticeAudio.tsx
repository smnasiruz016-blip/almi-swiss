"use client";

// RR-447 · practice listening audio. Every listening item carries `audioUrl`: a clip rendered ONCE with the free Swiss
// Edge voices (de-CH Jan / Leni, fr-CH Fabrice / Ariane; scripts/audio/render-edge.py) and committed at
// public/audio/ch/<stem>.mp3. Nothing is rendered at runtime, and the browser's own speech voice is never used (it sounded
// different on every device and was missing on some).
//
// This replaces TtsAudio. Its clip path pointed at WAV files that were gitignored and never deployed, so all 340 clips
// returned 404 on the live site and listening practice turned into reading the transcript.
//
// Practice may be replayed and the transcript may be shown on request (the timed mock plays each clip once:
// PlayOnceFragment, and its transcript only comes back after Finish).
import { useState } from "react";

export function PracticeAudio({ audioUrl, transcript }: { audioUrl?: string; transcript?: string }) {
  const [showText, setShowText] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="rounded-xl border border-almi-bg-peach bg-almi-bg-peach/40 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="text-lg">🎧</span>
        {audioUrl && !failed ? (
          /* No <track>: the transcript below is the caption, and it stays hidden until asked for. Showing it by default
             would turn every listening item into a reading item. */
          <audio controls preload="none" src={audioUrl} onError={() => setFailed(true)} className="min-h-[40px] w-full max-w-md">
            Your browser cannot play audio. Read the transcript below.
          </audio>
        ) : (
          <span className="text-sm text-almi-text-muted">The audio could not load. Read the transcript below.</span>
        )}
        {transcript ? (
          <button
            type="button"
            onClick={() => setShowText((v) => !v)}
            className="text-sm font-semibold text-almi-coral hover:underline"
          >
            {showText ? "Hide transcript" : "Show transcript"}
          </button>
        ) : null}
      </div>
      {transcript && (showText || failed || !audioUrl) && <p className="mt-3 whitespace-pre-wrap text-sm text-almi-text">{transcript}</p>}
    </div>
  );
}
