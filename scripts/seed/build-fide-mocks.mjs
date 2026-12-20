// RR-485 · builds src/data/fide-mocks-2026.json (12 full fide-style mocks, German and French) from the owner's packs, and
// the audio manifest for render-audio.py.
//
//   node scripts/seed/build-fide-mocks.mjs                 writes the data file
//   node scripts/seed/build-fide-mocks.mjs --audio <file>  also writes the audio manifest (never committed)
//
// Every text is the pack's, word for word. Added here: the language, the address of the mock, and the voice of each line.
//
// Voices: as tagged in the pack, with one correction. The pack gives every role-play partner the man's voice, also where
// the learner's own model answer says "Frau …" / "Madame" or the picture shows a woman. Those partners get the woman's
// voice. The learner's model answers are spoken by the voice of the learner's name in that mock; where partner and learner
// would share a voice, the learner's is pitched a little.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const VOICE = { DE: { F: "de-CH-LeniNeural", M: "de-CH-JanNeural" }, FR: { F: "fr-CH-ArianeNeural", M: "fr-CH-FabriceNeural" } };
const LEARNER = { "DE-M1": "F", "DE-M2": "M", "DE-M3": "M", "DE-M4": "F", "DE-M5": "M", "DE-M6": "F", "FR-M1": "M", "FR-M2": "F", "FR-M3": "F", "FR-M4": "F", "FR-M5": "M", "FR-M6": "F" };
const RATE = { A1: "-12%", A2: "-6%", B1: "+0%" };
const WOMAN_IN_PICTURE = new Set(["DE-M3-S2", "FR-M1-S2"]);

const clips = {};
const out = [];
for (const L of ["DE", "FR"]) {
  const pack = JSON.parse(readFileSync(join(ROOT, "scripts", "seed", "raw", "pack-2026", `SWISS_pack_${L}.json`), "utf8"));
  for (const m of pack.mocks) {
    const learner = VOICE[L][LEARNER[m.id]];
    for (const t of m.oral.speaking.tasks) {
      const rate = RATE[t.level];
      const say = (text, examiner) => [{ voice: learner, rate, pitch: learner === examiner ? "+14Hz" : "+0Hz", text }];
      if (!t.turns) { clips[`${t.id}-M1`] = say(t.model_answer, null); continue; }
      const woman = WOMAN_IN_PICTURE.has(t.id) || ((t.type === "phone_call" || t.type === "react_to_person") && t.turns.some((u) => /\bFrau \p{Lu}|\bMadame\b/u.test(u.model_answer) && !/Frau Dr\.|doctoresse/.test(u.model_answer.match(/(Frau|Madame)[^,.]*/)?.[0] ?? "")));
      t.turns.forEach((u, i) => {
        const v = woman ? VOICE[L].F : u.examiner_voice;
        clips[`${t.id}-E${i + 1}`] = [{ voice: v, rate, pitch: "+0Hz", text: u.examiner }];
        clips[`${t.id}-M${i + 1}`] = say(u.model_answer, v);
      });
    }
    for (const b of m.oral.listening.blocks) for (const i of b.items) clips[i.id] = i.transcript.map((x) => ({ voice: x.voice, rate: RATE[b.level], pitch: "+0Hz", text: x.text }));
    out.push({ ...m, language: L, slug: m.id.toLowerCase() });
  }
}
mkdirSync(join(ROOT, "src", "data"), { recursive: true });
writeFileSync(join(ROOT, "src", "data", "fide-mocks-2026.json"), JSON.stringify(out, null, 1) + "\n");
const k = process.argv.indexOf("--audio");
if (k > 0) writeFileSync(process.argv[k + 1], JSON.stringify(clips));
console.log(`${out.length} mocks, ${Object.keys(clips).length} clips`);
