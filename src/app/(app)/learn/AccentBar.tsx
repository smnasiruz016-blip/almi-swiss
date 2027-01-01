"use client";
// THE UMLAUT BAR: ä ö ü Ä Ö Ü under every field where German is typed. They count in this course, and many learners type on a
// keyboard that does not have them. The teaching engine (src/teach) is a shared copy and is not changed for this: the bar finds its answer field
// by the language of the field, puts itself under it, and goes when the answer is checked or the field is gone.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const LETTERS = [..."äöüÄÖÜ"];
type Bar = { field: HTMLInputElement; host: HTMLElement };

function type(field: HTMLInputElement, letter: string) {
  const a = field.selectionStart ?? field.value.length, b = field.selectionEnd ?? a, next = field.value.slice(0, a) + letter + field.value.slice(b);
  if (field.maxLength > 0 && next.length > field.maxLength) return;
  // the setter of the element itself: React then sees the change as typed
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, next);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.focus();
  requestAnimationFrame(() => field.setSelectionRange(a + letter.length, a + letter.length));
}

export function AccentBar() {
  const [bars, setBars] = useState<Bar[]>([]);
  useEffect(() => {
    let now: Bar[] = [];
    const look = () => {
      const fields = [...document.querySelectorAll<HTMLInputElement>('.teach input[lang="de-CH"]')].filter((f) => !f.readOnly);
      const keep = now.filter((b) => fields.includes(b.field) && b.host.isConnected && b.field.nextElementSibling === b.host);
      const gone = now.filter((b) => !keep.includes(b)), add = fields.filter((f) => !keep.some((b) => b.field === f));
      if (!gone.length && !add.length) return;
      gone.forEach((b) => b.host.remove());
      now = [...keep, ...add.map((field) => {
        field.setAttribute("autocorrect", "off");
        field.spellcheck = false;
        const host = document.createElement("div");
        field.after(host);
        return { field, host };
      })];
      setBars(now);
    };
    look();
    const watch = new MutationObserver(look);
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["readonly"] });
    return () => { watch.disconnect(); now.forEach((b) => b.host.remove()); };
  }, []);
  return bars.map(({ field, host }, n) => createPortal(
    <div role="group" aria-label="German letters" data-testid="accent-bar" lang="de-CH" dir="ltr" className="mt-2 flex flex-wrap gap-2">
      {LETTERS.map((x) => (
        <button key={x} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => type(field, x)} className="min-h-[44px] min-w-[44px] rounded-xl border border-almi-ink/20 bg-white text-lg text-almi-ink hover:border-almi-teal">{x}</button>
      ))}
    </div>, host, `bar-${n}`));
}
