import * as React from "react";
import type { Society } from "@noopolis/model";
import type { WorldLinkMarks } from "../../worlds/contract/index.ts";
import { OPEN_LINKS_EVENT, usePublishReceipts } from "../shared/index.ts";
import { useLinkMarks } from "./link-map.ts";

export const loadLinkSheet = () => import("./LinkSheet.tsx");

const Sheet = React.lazy(() => loadLinkSheet().then(m => ({ default: m.LinkSheet })));

/** Mounts the sheet while it is open: Add a system's Shared weather opens it through one window event. */
export function LinkSheetHost({ project, onMarks }: { project: Society; onMarks(marks: WorldLinkMarks | null): void }): React.JSX.Element | null {
  const [open, setOpen] = React.useState(false);
  useLinkMarks(project, open, onMarks);
  usePublishReceipts(project);
  React.useEffect(() => {
    const show = (): void => setOpen(true);
    window.addEventListener(OPEN_LINKS_EVENT, show);
    return () => window.removeEventListener(OPEN_LINKS_EVENT, show);
  }, []);
  const close = React.useCallback(() => setOpen(false), []);
  return open ? (
    <React.Suspense fallback={<aside className="v33-link-sheet" aria-busy="true" />}><Sheet project={project} close={close} /></React.Suspense>
  ) : null;
}
