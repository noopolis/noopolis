// The Library page: the browsing shell filled with the Library's header, sidebar and results.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { LibraryWorkspace } from "../simulation/catalog/index.ts";
import {
  LibraryHeader, LibraryResults, LibrarySidebar, useLibraryBrowser, type LibraryAction, type LibraryStore,
} from "../workbench/library/index.ts";
import type { ViewState, WorldSlot } from "../workbench/shared/index.ts";
import { BrowseShell } from "./BrowseWorkspace.tsx";
import { WorldPreview } from "./EditorSurface.tsx";

export interface LibraryPageProps {
  data: LibraryWorkspace;
  project?: Society | null | undefined;
  ui: ViewState;
  libraries: LibraryStore;
  onAction: LibraryAction;
}

const world: WorldSlot = (props) => <WorldPreview {...props} />;

export function LibraryPage({ data, project, ui, libraries, onAction }: LibraryPageProps): React.JSX.Element | null {
  const library = useLibraryBrowser(data, ui, onAction);
  if (!library) return null;
  return (
    <BrowseShell project={project} ui={ui} header={<LibraryHeader library={library} />} sidebarId="library-sidebar"
      sidebar={<LibrarySidebar data={data} project={project} ui={ui} libraries={libraries} library={library} onAction={onAction} />}
      workKey={library.source + "/" + library.tab}>
      <LibraryResults library={library} project={project} data={data} libraries={libraries} world={world} onAction={onAction} />
    </BrowseShell>
  );
}
