// RR-485 · the section clock of every full fide-style mock: the network mock countdown standard, as in AlmiDutch RR-484
// src/lib/nl/mock-clock.ts.
//
// Imports nothing: FideMockRunner (a client component) and the RR-485 gate both read it.
//
// The rules:
//   - each section's deadline is stored in the browser (localStorage, keyed by exam, mock and section), with the
//     learner's answers, so a reload or a new visit keeps the same deadline and the same answers;
//   - entering a mock that has a stored, unfinished attempt asks first: "Resume mock" or "Start a new mock";
//   - at zero while the learner is on the page the section ends by itself: inputs lock, "Time is up for this
//     section", what was answered is kept (and marked with the mock), and the next section is offered;
//   - if the deadline passed while the learner was away, the section is NEVER submitted silently: the learner
//     chooses "Submit what I had" or "Start this section again".
// Client storage only: the server keeps finished mocks (SwissAttempt rows at Finish), never a running clock.

/** answers: one flat record of everything the learner did in the section (see ownerOf in FideMockRunner).
 *  done: the section was closed (by the learner, at zero, or by "Submit what I had"). */
export type StoredSection = { deadline: number; answers: Record<string, string>; done?: boolean };

/** "fresh": nothing stored, start a new clock. "running": time left. "expired-away": the deadline passed before this
 *  page load, so the learner was not there when it ran out. */
export type ClockPhase = "fresh" | "running" | "expired-away";

export const STORAGE_PREFIX = "almich-mock";
export const storageKey = (exam: string, form: string, section: string) => `${STORAGE_PREFIX}:${exam}:${form}:${section}`;

export function parseStored(raw: string | null): StoredSection | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<StoredSection>;
    if (typeof v.deadline !== "number" || !Number.isFinite(v.deadline)) return null;
    const answers: Record<string, string> = {};
    if (v.answers && typeof v.answers === "object" && !Array.isArray(v.answers))
      for (const [k, x] of Object.entries(v.answers)) if (typeof x === "string") answers[k] = x;
    return v.done === true ? { deadline: v.deadline, answers, done: true } : { deadline: v.deadline, answers };
  } catch {
    return null;
  }
}

/** What a page load finds for the section the learner is in. Decided once, at load (or at "Resume mock"). */
export function phaseOnLoad(stored: StoredSection | null, now: number): ClockPhase {
  if (!stored) return "fresh";
  return now >= stored.deadline ? "expired-away" : "running";
}

/** The section to resume: the first one not closed. -1 when every section is closed (nothing to resume). */
export function resumeIndex(stored: (StoredSection | null)[]): number {
  return stored.findIndex((s) => !s?.done);
}

/** A stored attempt is unfinished when some section has a clock and not every section is closed. */
export function hasUnfinished(stored: (StoredSection | null)[]): boolean {
  return stored.some(Boolean) && resumeIndex(stored) >= 0;
}

export function newDeadline(now: number, minutes: number): number {
  return now + minutes * 60_000;
}

export function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** The only case in which a section closes without a click: the learner is on the page (the clock was running when
 *  the page loaded) and the clock has just reached zero. */
export function autoSubmitAtZero(phaseAtLoad: ClockPhase, left: number): boolean {
  return phaseAtLoad !== "expired-away" && left === 0;
}

export const TIME_UP_COPY = "Time is up for this section";
export const AWAY_COPY = "Time ran out for this section while you were away";
export const SUBMIT_WHAT_I_HAD = "Submit what I had";
export const START_AGAIN = "Start this section again";
export const RESUME_MOCK = "Resume mock";
export const START_NEW_MOCK = "Start a new mock";
