// RR-447 · render smoke test: every served objective item renders in practice (with its clip player) and in the timed
// mock (stripped payload: no transcript, no clip URL, no model answer), every productive task renders in the composer,
// and the mock runner renders its intro for every mock sitting. Server-side render only (react-dom/server), no browser.
//
//   npx tsx scripts/gates/rr447-render.tsx
import * as React from "react";
import { renderToString } from "react-dom/server";
import { BUNDLE_FILES, stableItemId } from "../../src/lib/ch/items";
import { ALL_EXAMS } from "../../src/lib/ch/registry";
import { itemsForSurface } from "../../src/lib/ch/items";
import { clientPayload } from "../../src/lib/ch/client-item";
import { MOCK_FORMS, mockSitting, toMockClientItem } from "../../src/lib/ch/mocks";
import { LISTEN_READ_SECONDS } from "../../src/lib/ch/mock-shared";
import { isObjectiveTask } from "../../src/lib/ch/types";
import { ObjectiveTask } from "../../src/components/ch/ObjectiveTask";
import { ProductiveComposer } from "../../src/components/ch/ProductiveComposer";
import { MockFormRunner } from "../../src/components/ch/MockFormRunner";
import type { RunnerItem } from "../../src/components/ch/shared";

void React;
const crashes: string[] = [];
let objective = 0, productive = 0, sittings = 0;
const noop = () => {};
for (const e of ALL_EXAMS) {
  for (const skill of e.skills) {
    for (const it of itemsForSurface(e, skill)) {
      const base = { id: stableItemId(it), language: it.language, title: it.title, prompt: it.prompt, exam: it.exam, skill: it.skill, taskType: it.taskType, cefr: it.cefr, maxPoints: it.maxPoints };
      try {
        if (isObjectiveTask(it.taskType)) {
          renderToString(<ObjectiveTask item={{ ...base, payload: clientPayload(it, "practice") } as RunnerItem} disabled={false} onChange={noop} />);
          renderToString(<ObjectiveTask item={{ ...base, payload: clientPayload(it, "mock") } as RunnerItem} disabled={false} onChange={noop} />);
          objective++;
        } else {
          renderToString(<ProductiveComposer examName={e.name} skill={it.skill} items={[{ ...base, payload: clientPayload(it, "practice") }]} />);
          productive++;
        }
      } catch (err) {
        crashes.push(`${e.slug} ${skill} "${it.title}": ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
}
for (const f of MOCK_FORMS) {
  for (const pair of f.pairs) {
    const sit = mockSitting(f, pair, 7);
    try {
      renderToString(
        <MockFormRunner examSlug={f.exam.slug} examName={f.exam.name} language={f.exam.language} pair={pair} seed={7} parts={f.parts} items={sit.flatMap((s) => s.items.map(toMockClientItem))} readSeconds={LISTEN_READ_SECONDS} />,
      );
      sittings++;
    } catch (err) {
      crashes.push(`mock ${f.exam.slug} ${pair}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
console.log(`=== RR-447 render — ${BUNDLE_FILES.length} bundles · ${objective} objective items (practice + mock) · ${productive} productive tasks · ${sittings} mock runners ===`);
if (crashes.length) {
  for (const c of crashes.slice(0, 30)) console.log(`✗ ${c}`);
  process.exit(1);
}
console.log("✓ every served item renders in practice and in the mock; every mock runner renders");
