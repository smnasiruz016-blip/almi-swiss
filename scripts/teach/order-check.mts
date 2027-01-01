// ORDER QUESTIONS HAVE ONE ANSWER. Every arrangement of every ORDER question goes through the app's own marking: exactly one sentence may
// be accepted, and it must be the key. The capital letter and the full stop must also show where the sentence begins and ends: "Heute gehe ich
// ins Kino" is as good as "Ich gehe heute ins Kino", so a piece set without them could have two right answers. What a machine cannot
// judge (is another order good German?) was read by the pack's reviewers (order_permutations_full.txt, 53 questions).
//   npx tsx scripts/teach/order-check.mts [--list] [--red]
import { readFileSync } from "node:fs";
import { markExercise } from "../../src/teach/engine/mark";
import type { Exercise, TeachBundle } from "../../src/teach/engine/types";

type Order = Extract<Exercise, { type: "ORDER" }>;
/** A whole sentence shows both ends: exactly one piece begins with a capital, exactly one ends with . ? or !. A row of words (the days,
 *  the months) and the letters of lesson 0 have neither. */
const ends = (e: Order) => { const t = e.pieces.map((p) => p.text), first = t.filter((x) => /^\p{Lu}/u.test(x)).length, last = t.filter((x) => /[.?!]$/.test(x)).length; return { first, last }; };
const perms = (n: number): number[][] => (n === 0 ? [[]] : perms(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)])));
const say = (e: Order, o: number[]) => o.map((i) => e.pieces[i].text).join(" ");

function check(all: Order[], mark = markExercise) {
  const errs: string[] = []; let tried = 0;
  for (const e of all) {
    const key = say(e, e.order), ok = new Set<string>();
    for (const p of perms(e.pieces.length)) { tried++; if (mark(e, p, true)) ok.add(say(e, p)); }
    if (ok.size !== 1 || !ok.has(key)) errs.push(`${e.id}: ${ok.size} accepted sentences (${[...ok].join(" / ") || "none"}), the key is ${key}`);
    const { first, last } = ends(e), small = e.pieces.every((p) => p.text.length < 4);
    if (!small && last > 0 ? last !== 1 || first < 1 /* every German noun has a capital, so more than one piece may begin with one */ || !/^\p{Lu}/u.test(key) || !/[.?!]$/.test(key) : last > 0) errs.push(`${e.id}: the pieces do not show where the sentence begins and ends (${key})`);
  }
  return { errs, tried };
}

const bundle = JSON.parse(readFileSync("src/data/teach/bundle.json", "utf8")) as TeachBundle;
const items = bundle.lessons.flatMap((l) => l.exercises).filter((e): e is Order & typeof e => e.type === "ORDER");
if (process.argv.includes("--list")) for (const e of items) console.log(e.id, "|", e.prompt.en, "|", say(e, e.order), "|", e.pieces.map((p) => p.text).join(" / "));
if (process.argv.includes("--red")) {
  const first = items[0], piece = (text: string) => ({ ...first.pieces[0], text });
  const plants: [string, () => string[]][] = [
    ["the marking accepts any order", () => check(items, () => true).errs],
    ["the marking accepts nothing", () => check(items, () => false).errs],
    ["a sentence without its capital and full stop", () => check([{ ...first, pieces: ["ich", "um sieben Uhr", "stehe auf."].map(piece), order: [0, 1, 2] }]).errs],
    ["two pieces end the sentence", () => check([{ ...first, pieces: ["Ich fahre.", "nach", "Lahore."].map(piece), order: [0, 1, 2] }]).errs],
    ["the key begins in the middle", () => check([{ ...first, pieces: ["wohnen", "Wo", "Sie?"].map(piece), order: [0, 1, 2] }]).errs],
  ];
  const blind = plants.filter(([, f]) => !f().length).map(([n]) => n);
  console.log(blind.length ? `ORDER CHECK --red: BLIND to ${blind.join("; ")}` : `ORDER CHECK --red: ${plants.length}/${plants.length} planted faults caught`);
  process.exit(blind.length ? 1 : 0);
}
const { errs, tried } = check(items);
if (!items.length && bundle.packVersion !== null) errs.push("no ORDER question found: the check saw nothing");
for (const e of errs) console.error(`FAIL ${e}`);
console.log(errs.length ? `ORDER CHECK FAIL (${errs.length})` : `ORDER CHECK PASS (${items.length} questions, ${tried} arrangements, one accepted sentence each)`);
process.exit(errs.length ? 1 : 0);
