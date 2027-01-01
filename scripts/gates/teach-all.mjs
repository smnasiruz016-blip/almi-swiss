// The gates of the German teacher (/learn), in the Vercel build and locally, each GREEN run followed by its planted-fault (--red) proof where it has one.
// A gate whose --red run does not catch every planted fault fails the build like a RED gate: a gate that cannot refuse is not a
// gate. Pure node + tsx; no network, no database, no secrets. Run: node scripts/gates/teach-all.mjs
import { spawn } from "node:child_process";

const tsx = [process.execPath, "--import", "tsx"];
const GATES = [
  ["German teacher", [...tsx, "scripts/gates/teach-gate.mts"]],
  ...[1, 2, 3].map((k) => [`German teacher --red ${k}/3`, [...tsx, "scripts/gates/teach-gate.mts", "--red", `--part=${k}/3`]]),
  ["one answer to every ORDER question", [...tsx, "scripts/teach/order-check.mts"]],
  ["one answer to every ORDER question --red", [...tsx, "scripts/teach/order-check.mts", "--red"]],
  ["Arabic speaks to everyone", ["node", "scripts/gates/arabic-address.mjs"]],
  ["Arabic speaks to everyone --red", ["node", "scripts/gates/arabic-address.mjs", "--red"]],
  ["German keeps its order inside Arabic", [...tsx, "scripts/gates/rtl-runs.mts"]],
  ["German keeps its order inside Arabic --red", [...tsx, "scripts/gates/rtl-runs.mts", "--red"]],
  ["shared engine", ["node", "scripts/gates/engine-fingerprint.mjs"]],
  ["shared engine --red", ["node", "scripts/gates/engine-fingerprint.mjs", "--red"]],
  ["a language with spaces", [...tsx, "scripts/teach/word-languages.test.mts"]],
  ["a language with spaces --red", [...tsx, "scripts/teach/word-languages.test.mts", "--red"]],
];

// A gate may finish its work and still not close (rtl-runs --red, twice on Windows, Dec 2026). It is stopped after LIMIT and run once more; a
// second time is a FAIL, never a PASS. Each gate is ONE process (node --import tsx), so stopping it leaves nothing behind.
const LIMIT = 150_000;
// The gates do not depend on each other, so four run at the same time; the list is printed in its own order.
const results = new Array(GATES.length);
let next = 0;
const run = ([cmd, ...args]) => new Promise((done) => {
  const p = spawn(cmd, args, { windowsHide: true });
  let out = "", late = false;
  const clock = setTimeout(() => { late = true; p.kill("SIGKILL"); }, LIMIT);
  p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (out += d));
  p.on("error", (e) => { clearTimeout(clock); done({ status: 1, out: String(e) }); }); p.on("close", (status) => { clearTimeout(clock); done({ status: late ? 1 : status, late, out: late ? out + "\nError: did not close within " + LIMIT / 1000 + " s" : out }); });
});
const one = async ([, command]) => { const first = await run(command); return first.late ? run(command) : first; };
await Promise.all(Array.from({ length: 4 }, async () => { while (next < GATES.length) { const k = next++; results[k] = await one(GATES[k]); } }));

let failed = 0;
GATES.forEach(([name], k) => {
  const { status, out: text } = results[k], out = text.trim().split(/\r?\n/), pass = status === 0;
  if (!pass) failed++;
  console.log(`[${pass ? "PASS" : "FAIL"}] ${name} — ${out[out.length - 1] ?? ""}`);
  if (!pass) for (const l of out.filter((x) => /FAIL|BLIND|Error|error/.test(x)).slice(0, 15)) console.log(`        ${l}`);
});
console.log(failed ? `\nTEACHER GATES FAIL (${failed} of ${GATES.length})` : `\nTEACHER GATES PASS (${GATES.length} of ${GATES.length})`);
process.exit(failed ? 1 : 0);
