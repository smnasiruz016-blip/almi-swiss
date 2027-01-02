// The way from the exam pages to the beginners' course (owner's rule of 2 January 2027: the home page and every test page link to it clearly).
import Link from "next/link";
import { COURSE_IN, COURSE_TITLE } from "@/lib/teach/inside";

export function CourseLink() {
  return !COURSE_IN ? null : (
    <Link href="/learn" data-testid="course-link" className="flex min-h-[48px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border-2 border-almi-coral bg-almi-paper px-4 py-3 text-almi-ink hover:bg-almi-bg-peach/30">
      <span className="min-w-0 font-semibold"><span aria-hidden="true">📖 </span>{COURSE_TITLE}</span>
      <span className="font-semibold underline">Open the course <span aria-hidden="true">→</span></span>
    </Link>
  );
}
