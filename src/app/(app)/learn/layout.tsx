// The course pages. The shared teaching engine (src/teach) is a copy and is never changed here; globals.css already gives coral and teal TEXT its
// readable tones on every page of this site (scripts/seo/health-gate.mjs). "teach" is how the accent bar finds the answer fields.
import { AccentBar } from "./AccentBar";

export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return <><div className="teach">{children}</div><AccentBar /></>;
}
