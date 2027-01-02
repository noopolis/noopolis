// The Library page: the browsing shell's slots filled with the Library's header, sidebar and results.
import * as React from "react";
import { LibraryHeader, LibraryResults, LibrarySidebar, libraryBrowser } from "../workbench/library/index.ts";
import type { WorldSlot } from "../workbench/shared/index.ts";
import { BrowseWorkspace, type BrowseSlots, type BrowseWorkspaceProps, type LibraryPageProps } from "./BrowseWorkspace.tsx";
import { WorldPreview } from "./EditorSurface.tsx";

const world: WorldSlot = (props) => <WorldPreview {...props} />;

export function libraryPage({ state, data, project, ui, libraries, onAction }: LibraryPageProps): BrowseSlots | null {
  const library = libraryBrowser(state, data, ui, onAction);
  if (!library) return null;
  return {
    header: <LibraryHeader library={library} />,
    sidebarId: "library-sidebar",
    sidebar: <LibrarySidebar data={data} project={project} ui={ui} libraries={libraries} library={library} onAction={onAction} />,
    workKey: library.source + "/" + library.tab,
    children: <LibraryResults library={library} project={project} data={data} libraries={libraries} world={world} onAction={onAction} />,
  };
}


export function LibraryWorkspace(props: BrowseWorkspaceProps): React.JSX.Element {
  return <BrowseWorkspace {...props} library={libraryPage} />;
}
