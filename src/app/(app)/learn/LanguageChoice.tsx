"use client";

// The choice of the explanation language, where nobody can miss it: three buttons at the top of the course page and, before a learner has
// started, of the placement test too. It saves exactly what the small menu of the shared engine saves (src/teach is a copy and is never
// changed here); on the course page that menu is hidden (globals.css, .lang-choice), so the choice stands there once.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { UI_LANGS, type UiLang } from "@/teach/engine/types";
import { post } from "@/teach/ui/parts";
import { STRINGS } from "@/teach/ui/strings";

const FIRST_VISIT: Record<UiLang, string> = {
  en: "First choose your language. Every explanation, hint and correction comes in it. You can change it here at any time.",
  "ur-Latn": "Pehle apni zaban chunein. Har wazahat, ishara aur islah isi zaban mein aayegi. Aap ise yahan kabhi bhi badal sakte hain.",
  ar: "ابدأ باختيار لغتك. ستظهر كل الشروح والتلميحات والتصحيحات بها، ويمكن تغييرها هنا في أي وقت.",
};
const SHOWN: Record<UiLang, string> = { en: "English", "ur-Latn": "Roman Urdu", ar: "العربية" };

export function LanguageChoice({ ui, first }: { ui: UiLang; first: boolean }) {
  const router = useRouter(), [busy, setBusy] = useState(false), [bad, setBad] = useState(false);
  const pick = async (v: UiLang) => {
    if (v === ui) return;
    setBusy(true);
    const r = await post("profile", { ui: v });
    setBusy(false); setBad(!r.ok);
    if (r.ok) router.refresh();
  };
  return (
    <section data-testid="language-choice" aria-labelledby="language-choice" lang={ui} dir={ui === "ar" ? "rtl" : "ltr"} className={`rounded-2xl border-2 bg-almi-paper p-4 sm:p-5 ${first ? "border-almi-coral" : "border-almi-bg-peach"}`}>
      <h2 id="language-choice" className="text-lg font-semibold text-almi-ink">{STRINGS[ui].explainIn}</h2>
      {first ? <p className="mt-1 text-sm text-almi-text">{FIRST_VISIT[ui]}</p> : null}
      <div role="group" aria-labelledby="language-choice" className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {UI_LANGS.map((l) => (
          <button key={l} type="button" lang={l} dir={l === "ar" ? "rtl" : "ltr"} aria-pressed={l === ui} disabled={busy} onClick={() => void pick(l)}
            className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 px-4 text-base font-semibold text-almi-ink disabled:opacity-60 ${l === ui ? "border-almi-coral bg-almi-coral/15" : "border-almi-ink/20 bg-white hover:border-almi-coral"}`}>
            {l === ui ? <span aria-hidden="true">✓</span> : null}{SHOWN[l]}
          </button>
        ))}
      </div>
      <p role="alert" className="text-sm text-almi-ink">{bad ? STRINGS[ui].tryAgain : ""}</p>
    </section>
  );
}
