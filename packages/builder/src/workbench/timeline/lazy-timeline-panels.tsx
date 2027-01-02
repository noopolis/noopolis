import * as React from "react";
import type { SessionActivityPanelProps } from "./SessionActivityPanel.tsx";
import type { TimelineDrawerProps } from "./TimelineDrawer.tsx";

export type { SessionActivitySavedState } from "./SessionActivityPanel.tsx";
export const loadSessionActivityPanel = () => import("./SessionActivityPanel.tsx");
export const loadTimelineDrawer = () => import("./TimelineDrawer.tsx");

const Activity = React.lazy(() => loadSessionActivityPanel().then(m => ({ default: m.SessionActivityPanel })));
const Timeline = React.lazy(() => loadTimelineDrawer().then(m => ({ default: m.TimelineDrawer })));

export function SessionActivityPanel(props: SessionActivityPanelProps): React.JSX.Element {
  return (
    <React.Suspense fallback={<section className="live-panel" data-view={props.view} aria-busy="true" />}>
      <Activity {...props} />
    </React.Suspense>
  );
}

export function TimelineDrawer(props: TimelineDrawerProps): React.JSX.Element {
  return <React.Suspense fallback={null}><Timeline {...props} /></React.Suspense>;
}
