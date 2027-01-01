// WHAT THE COURSE HOLDS NOW, in one place. Every count comes from the served lessons and every limit from the code that enforces it, so no
// page can promise more than a learner gets (scripts/gates/teach-gate.mts, part "honesty").
import { DAILY_TURNS } from "@/teach/engine/cap";
import { LESSONS, LESSONS_IN, REVIEW_ID } from "./product";

export const COURSE_IN = LESSONS_IN;
export const LESSON_COUNT = LESSONS.lessons.filter((l) => l.kind !== "review").length;
export const COURSE_LINE = `German course for beginners: ${LESSON_COUNT} A1 lessons with audio${REVIEW_ID ? " and one review lesson" : ""}, explained in English, Roman Urdu or Arabic`;
export const TALK_LINE = `Conversation practice with the AI teacher in the course: up to ${DAILY_TURNS} messages a day`;
/** Said wherever somebody may buy or begin: there is one level, and who wrote it. */
export const ONLY_A1 = "The course has only the A1 (beginner) level for now. Lessons for A2 and B1 do not exist yet. AI-written, AI-reviewed.";
/** The section on the home page: the owner's wording of 1 Jan 2027, the same in every language app. The number is every lesson served, with the review lesson. */
export const COURSE_TITLE = "Learn German (Switzerland) from zero: explained in English, Roman Urdu or Arabic";
export const COURSE_ABOUT = `${LESSONS.lessons.length} lessons, from the alphabet to everyday conversations. Audio for every word and sentence, and an AI teacher to practise with. Every explanation, hint and correction comes in the language you choose: English, Roman Urdu or Arabic.`;
