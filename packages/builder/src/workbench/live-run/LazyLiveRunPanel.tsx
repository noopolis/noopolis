// Code-split entry for the floating Live Run drawer so website builds and closed sessions pay zero cost.
import * as React from "react";
import type { LiveRunPanelProps } from "./LiveRunPanel.tsx";

const Panel = React.lazy(() => import("./LiveRunPanel.tsx").then((m) => ({ default: m.LiveRunPanel })));

export function LazyLiveRunPanel(props: LiveRunPanelProps): React.JSX.Element {
  return (
    <React.Suspense fallback={<aside className="live-run-drawer" aria-label="Live run configuration" aria-busy="true" />}>
      <Panel {...props} />
    </React.Suspense>
  );
}
