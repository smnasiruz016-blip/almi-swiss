// RR-447 · the mock's listening rule: each fragment plays ONCE, after a short of reading time. No replay, no
// seeking, no pause. Practice keeps its own player.
//
// A pure state machine, so the gate can drive it without a browser:
//   ready ──press──▶ reading ──readDone──▶ starting ──started──▶ playing ──ended──▶ played
//                                             │
//                                             └──failed──▶ ready   (the audio never started: not a play, so it may retry)
// Once audio has started, nothing leads back to a state that can start it again. A failure after the start ends it.
export type PlayState = "ready" | "reading" | "starting" | "playing" | "played";
export type PlayEvent = "press" | "readDone" | "started" | "ended" | "failed";

export function nextPlayState(s: PlayState, e: PlayEvent): PlayState {
  switch (e) {
    case "press":
      return s === "ready" ? "reading" : s;
    case "readDone":
      return s === "reading" ? "starting" : s;
    case "started":
      return s === "starting" ? "playing" : s;
    case "ended":
      return s === "playing" || s === "starting" ? "played" : s;
    case "failed":
      return s === "starting" ? "ready" : s === "playing" ? "played" : s;
  }
}

/** true only for a state in which audio may be started: "starting" is reached from "reading" alone */
export const mayPlay = (s: PlayState) => s === "starting";
/** true only for the press that may begin a fragment */
export const mayPress = (s: PlayState) => nextPlayState(s, "press") !== s;
