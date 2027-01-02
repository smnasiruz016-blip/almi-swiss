// The German teacher's home. With no verified pack in, it says lessons are coming; it never shows an invented one.
import type { Metadata } from "next";
import { hasPracticeAccess, lockedCopy } from "@/lib/billing/free-access";
import { LESSONS, LESSONS_IN, REVIEW_ID, TEACH, focusOf } from "@/lib/teach/product";
import { requireTeachUser } from "@/lib/teach/guest";
import { lessonStates, profileOf, today, wordStates } from "@/lib/teach/store";
import { byPath, dueWords, isOpen, nextStep } from "@/teach/engine/path";
import { TeachHome, type HomeProps } from "@/teach/ui/Home";
import { Say } from "@/teach/ui/parts";
import { TARGET_STYLE } from "@/lib/teach/product";
import COURSE_INTRO from "@/data/teach/course-intro.json";
import ABOUT_CREDIT from "@/data/teach/about-credit.json";
import { LanguageChoice } from "./LanguageChoice";

export const metadata: Metadata = { title: "Learn German", robots: { index: false } };

export default async function LearnPage() {
  const user = await requireTeachUser();
  const [p, done, words] = await Promise.all([profileOf(user.id), lessonStates(user.id), wordStates(user.id)]);
  const all = LESSONS.lessons, start = p.start ?? "A1", n = nextStep(all, start, done, words, today());
  const labels = (ids: string[]) => ids.map(focusOf).filter((x) => !!x);
  const next: HomeProps["next"] = n.kind === "REVIEW" ? { kind: "REVIEW", count: n.words.length } : n.kind === "FINISHED" ? n : { kind: n.kind, id: n.lesson.id, title: n.lesson.title, focus: labels(n.focus), ...(n.kind === "AGAIN" ? { missed: n.missed } : {}) };
  const taught = new Set(all.flatMap((l) => l.words.map((w) => w.id)));
  const locked = LESSONS_IN && !hasPracticeAccess(user) ? lockedCopy(user) : null;
  return (
    <div className="lang-choice space-y-6">
      <LanguageChoice ui={p.ui} first={!p.start && p.placed === null} />
      {locked ? <p className="rounded-2xl border border-almi-accent/40 bg-almi-accent/10 px-4 py-4 text-almi-ink">{locked.title}. {locked.line} <a href={locked.href} className="font-semibold text-almi-teal-text underline">{locked.cta}</a></p> : null}
      <TeachHome
        ui={p.ui} start={p.start} home="/learn" ready={LESSONS_IN} hasPlacement={LESSONS.placement.length > 0}
        placed={p.above ? { message: LESSONS.placementPolicy!.results[p.placed!], offer: REVIEW_ID && !locked ? { text: LESSONS.placementPolicy!.offerReview, id: REVIEW_ID } : null } : null}
        next={next} due={dueWords(words, today()).filter((id) => taught.has(id)).length}
        lessons={[...all].sort(byPath).map((l) => { const d = done.find((x) => x.lessonId === l.id); return { id: l.id, level: l.level, levelName: TEACH.lessonLevelName(l.level), title: l.title, done: !!d?.done, open: !locked && isOpen(all, start, done, l, p.above), right: d?.right ?? 0, total: l.exercises.length }; })}
      />
      {/* What the course is and is not (the pack's own words, with its sources in declared.json). */}
      <div className="rounded-2xl border border-almi-ink/10 bg-almi-paper px-4 py-4 text-sm leading-relaxed text-almi-text" data-testid="course-intro"><Say e={COURSE_INTRO.text} ui={p.ui} tc={TARGET_STYLE} />
        <p className="mt-3 text-xs" data-testid="about-credit"><Say e={ABOUT_CREDIT.text} ui={p.ui} tc={TARGET_STYLE} /> {ABOUT_CREDIT.links.map((l) => <a key={l.url} href={l.url} dir="ltr" className="me-3 inline-block underline">{l.name}</a>)}</p>
      </div>
    </div>
  );
}
