import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LESSONS, TARGET_STYLE } from "@/lib/teach/product";
import { requireTeachUser } from "@/lib/teach/guest";
import { profileOf } from "@/lib/teach/store";
import { Placement } from "@/teach/ui/Placement";
import { LanguageChoice } from "../LanguageChoice";

export const metadata: Metadata = { title: "Placement test", robots: { index: false } };

export default async function PlacementPage() {
  const user = await requireTeachUser();
  if (!LESSONS.placement.length || !LESSONS.placementPolicy) redirect("/learn");
  const p = await profileOf(user.id);
  return (
    <div className="space-y-6">
      {!p.start && p.placed === null ? <LanguageChoice ui={p.ui} first /> : null}
      <Placement ui={p.ui} tc={TARGET_STYLE} home="/learn" />
    </div>
  );
}
