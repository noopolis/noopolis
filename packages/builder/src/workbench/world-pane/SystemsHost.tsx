import * as React from "react";
import type { Society } from "@noopolis/model";
import { useForecastLog } from "./forecast-log-store.ts";
import { OPEN_SYSTEMS_EVENT } from "./systems-panel-model.ts";

export const loadSystemsPanel = () => import("./SystemsPanel.tsx");

const Panel = React.lazy(() => loadSystemsPanel().then(m => ({ default: m.SystemsPanel })));

/** Mounts the panel while it is open: the Measure panel's Systems pill opens it through one window event. */
export function SystemsHost({ project, inspectorOpen, selected, dismissNonce = 0 }: {
  project: Society;
  inspectorOpen?: boolean | undefined;
  selected?: string | undefined;
  dismissNonce?: number | undefined;
}): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  const { log } = useForecastLog(project.id);
  const prev = React.useRef({ inspectorOpen: !!inspectorOpen, selected, dismissNonce });
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_SYSTEMS_EVENT, show);
    return () => window.removeEventListener(OPEN_SYSTEMS_EVENT, show);
  }, []);
  React.useEffect(() => {
    const was = prev.current;
    prev.current = { inspectorOpen: !!inspectorOpen, selected, dismissNonce };
    if (!open) return;
    const inspectorActivated = !!inspectorOpen && (!was.inspectorOpen || was.selected !== selected);
    const dismissed = dismissNonce !== was.dismissNonce;
    if (inspectorActivated || dismissed) setOpen(false);
  }, [open, inspectorOpen, selected, dismissNonce]);
  return open ? (
    <React.Suspense fallback={<aside className="v33-systems-panel" aria-busy="true" />}>
      <Panel project={project} close={() => setOpen(false)} log={log} />
    </React.Suspense>
  ) : null;
}
