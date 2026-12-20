// RR-485 · one full fide-style mock. Server component: signed in and paid, like every mock. The browser receives the mock
// WITHOUT keys, reasons, transcripts, picture captions, examiner lines or model answers (lib/ch/fide-mocks.ts toClientMock).
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { hasPaidAccess } from "@/lib/billing/plans";
import { examBySlug } from "@/lib/ch/registry";
import { fideMockBySlug, toClientMock } from "@/lib/ch/fide-mocks";
import { FideMockRunner } from "@/components/ch/FideMockRunner";

export default async function FullMockPage({ params }: { params: Promise<{ exam: string; form: string }> }) {
  const user = await requireUser();
  const { exam: slug, form } = await params;
  const exam = examBySlug(slug);
  const mock = fideMockBySlug(form);
  if (!exam || !mock || exam.exam !== "FIDE" || exam.track === "GETTING_STARTED" || exam.language !== mock.language) notFound();
  if (!hasPaidAccess(user)) redirect("/account");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-wider text-almi-accent-deep">
          <Link href={`/practice/${exam.slug}`} className="hover:underline">{exam.name}</Link> · <Link href={`/practice/${exam.slug}/mock`} className="hover:underline">mock exams</Link>
        </p>
        <h1 className="mt-1 text-3xl font-semibold text-almi-ink">Full fide-style mock, {mock.route.replace("-", "–")}</h1>
        <p className="mt-2 max-w-2xl text-sm text-almi-text">
          Original tasks in the order, size and timing of the fide test. Not an official test: the result is an AlmiWorld estimate.
        </p>
      </header>
      <FideMockRunner mock={toClientMock(mock)} examSlug={exam.slug} />
    </div>
  );
}
