// THE WORD CHECK. Every German text of a lesson may use only what the learner has met by then:
//   1. a word taught in this lesson or an earlier one, or a form of it that the pack gives,
//   2. a form that a grammar example of this lesson or an earlier one shows,
//   3. a declared name, or a declared form or word (from its lesson on; the pack writes down every verb form it uses, no pattern is guessed).
// So a new lesson cannot use a word before it is taught. Used by the importer and, for the served bundle, by the gate.
// Placement questions are not checked: they must hold words above the learner's level.
import type { Lesson, TeachBundle } from "../../src/teach/engine/types";

export type DeclaredFile = { declaredNames?: { word: string; type: string }[]; declaredWords?: { lesson: string; word: string; reason: string }[]; chunkWords?: { lesson: string; word: string; reason: string }[] };

/** Problems in the declared lists themselves. */
export function checkDeclared(d: DeclaredFile, lessons: Pick<Lesson, "id">[]): string[] {
  const errs: string[] = [], ids = new Set(lessons.map((l) => l.id));
  for (const x of d.declaredNames ?? []) if (!x.word?.trim() || !x.type?.trim()) errs.push(`declaredNames: "${x.word}" needs word and type`);
  for (const [k, list] of Object.entries({ declaredWords: d.declaredWords ?? [], chunkWords: d.chunkWords ?? [] })) for (const x of list) if (!x.word?.trim() || !x.reason?.trim() || !ids.has(x.lesson)) errs.push(`${k}: "${x.word}" needs its lesson and a reason`);
  return errs;
}
/** Kept in the bundle: "word" = everywhere, "lesson:word" = from that lesson on. */
export const declaredWords = (d: DeclaredFile) => [...new Set([...(d.declaredNames ?? []).map((x) => x.word), ...[...(d.declaredWords ?? []), ...(d.chunkWords ?? [])].map((x) => `${x.lesson}:${x.word}`)])].sort();

/** The forms the pack gives for a word (das Kind, die Kinder; groß, große …) are met with the word, from its lesson on. */
export const givenForms = (lessons: { id: string; words: { forms?: { text: string }[] }[] }[]) => lessons.flatMap((l) => l.words.flatMap((x) => (x.forms ?? []).map((f) => `${l.id}:${f.text}`)));

/** Capital and small letters are one word here (Sie, sie). A letter said by its name (M, A, L, I, K.) is not a word. */
export const tokens = (s: string) => s.normalize("NFC").replace(/(?<!\p{L})[A-ZÄÖÜß](?!\p{L})/gu, " ").toLowerCase().match(/[a-zäöüß]+/g) ?? [];

export function checkWords(b: Pick<TeachBundle, "lessons">, declared: string[]): string[] {
  const errs: string[] = [], known = new Set<string>(), shown = new Set<string>(), always = new Set(declared.filter((x) => !/^a\d-\d\d-/.test(x)).flatMap(tokens));
  for (const l of [...b.lessons].sort((x, y) => (x.level < y.level ? -1 : x.level > y.level ? 1 : x.order - y.order))) {
    l.words.forEach((w) => tokens(w.text).forEach((t) => known.add(t)));
    l.grammar.forEach((g) => g.examples.map((e) => e.text).flatMap(tokens).forEach((t) => shown.add(t)));
    declared.filter((x) => x.startsWith(`${l.id}:`)).forEach((x) => tokens(x.slice(l.id.length + 1)).forEach((t) => known.add(t)));
    const fine = (t: string) => (l.order === 0 && t.length === 1) || always.has(t) || shown.has(t) || known.has(t);
    const one = (text: string | undefined, w: string) => { for (const t of tokens(text ?? "")) if (!fine(t)) errs.push(`lesson ${l.id} ${w}: "${t}" in "${text}" is not taught by then, not a given form, not shown in the grammar and not declared`); };
    l.dialogues.forEach((d) => d.lines.forEach((t) => one(t.text, "dialogue"))); l.speaking.forEach((t) => one(t.text, "speaking")); one(l.talk.opening.text, "talk");
    // wrong options may hold wrong forms, so of the options only the right one is checked
    l.exercises.forEach((e) => { const w = `exercise ${e.id}`; [e.show, ...(e.hear ?? [])].forEach((t) => one(t?.text, w)); if (e.type === "CHOICE") { const o = e.options[e.correct]; if (o && "text" in o) one(o.text, w); } else if (e.type === "ORDER") (l.order === 0 && e.pieces.every((p) => p.text.length < 4) /* the letters or parts of ONE word */ ? [e.order.map((i) => e.pieces[i].text).join(e.pieces.every((p) => p.text.length === 1) ? " " : "")] : e.pieces.map((p) => p.text)).forEach((x) => one(x, w));else one(e.accepted[0], w); }); // the other accepted answers only forgive a learner who knows more
  }
  return errs;
}

/** Every taught word is the subject of at least one question somewhere in the course. */
export function checkTested(b: Pick<TeachBundle, "lessons">): string[] {
  const asked = new Set(b.lessons.flatMap((l) => l.exercises.flatMap((e) => e.tests)));
  return b.lessons.flatMap((l) => l.words.filter((x) => !asked.has(x.id)).map((x) => `lesson ${l.id}: no question tests "${x.text}" (${x.id})`));
}
/** Roman Urdu that slipped into an English field. Only words that are not English and not German (so not "mein"); what stands in quotation marks is a quote. */
// A sentence about Urdu may hold Urdu words: it is taken out before the check.
const URDU = /\b(aap|apna|apni|apne|hai|hain|hoon|nahin|nahi|kya|kyun|kaise|kaisa|yeh|woh|lafz|alfaaz|jumla|sahi|ghalat|likhein|chunein|sunein|karein|tarteeb|aur|lekin|matlab|jaisi|jaisa|wala|wali|shukriya|sawal|jawab|muzakkar|muannas|zameer|sifat|unka|uska|liye|sath|pehle|baad)\b/i;
export function checkEnglish(o: unknown, path = ""): string[] {
  if (Array.isArray(o)) return o.flatMap((x, i) => checkEnglish(x, `${path}[${(x as { id?: string })?.id ?? i}]`));
  if (!o || typeof o !== "object") return [];
  return Object.entries(o).flatMap(([k, v]) => { if (k !== "en" || typeof v !== "string") return checkEnglish(v, `${path}.${k}`); const m = URDU.exec(v.replace(/[^.]*\bUrdu\b[^.]*(?:… hai)?[.]?/g, " ")); return m ? [`${path}: Roman Urdu "${m[0]}" in the English text "${v.slice(0, 80)}"`] : []; });
}
