// V33 anchored Project Menu: drops downward from the project title in the top bar
// with full project, workspace, providers, folder, and export access.
import * as React from "react";
import { createPortal } from "react-dom";
import type { Society } from "@noopolis/model";
import { Icon } from "@noopolis/ui/react";
import { AppLink, computeDockAnchor, pageUrl, type DockAnchorStyle, type ViewState } from "../workbench/shared/index.ts";
import { openExportSheet } from "./ExportMenu.tsx";

export interface TopBarProjectMenuProps {
  project: Society;
  ui: ViewState;
}

const MENU_WIDTH = 312;

// My projects opens the Projects page on its gallery of every saved project.
const projectsUrl = (): string => {
  const url = new URL(pageUrl("home"));
  url.searchParams.set("start", "projects");
  return url.href;
};

export function TopBarProjectMenu({ project, ui }: TopBarProjectMenuProps): React.JSX.Element {
  const [open, setOpen] = React.useState(false);
  const [anchor, setAnchor] = React.useState<DockAnchorStyle | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  const measure = React.useCallback((): void => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const header = trigger.closest("header")?.getBoundingClientRect();
    setAnchor(
      computeDockAnchor({
        trigger: {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: header ? Math.max(rect.bottom, header.bottom) : rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        panelWidth: MENU_WIDTH,
        direction: "down",
        align: "start",
      }),
    );
  }, []);

  React.useLayoutEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open, measure]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target instanceof Node ? event.target : null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [open]);

  const outlineOpen = ui.page === "map" && (ui.outline ?? !!project.dynamics);
  const close = (): void => setOpen(false);

  return (
    <div className="topbar-project v33-project-anchor">
      <button
        ref={triggerRef}
        type="button"
        className="v33-project-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={"Project menu: " + project.name}
        title={project.name}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="project-nameplate">{project.name}</span>
        <Icon name="down" />
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            aria-label="Project menu"
            className="v33-dock-panel v33-project-menu"
            data-dock-direction="down"
            style={anchor ? { left: anchor.left, top: anchor.top, width: anchor.width, maxHeight: anchor.maxHeight } : undefined}
          >
            <header className="v33-dock-head">
              <div className="v33-dock-titles">
                <strong>{project.name}</strong>
                <small>Project menu</small>
              </div>
              <button type="button" className="v33-dock-close" aria-label="Close project menu" onClick={close}>
                <Icon name="x" />
              </button>
            </header>
            <div className="v33-dock-body">
              <div className="v33-dock-group">
                {ui.page === "map" && (
                  <button type="button" role="menuitem" className="v33-dock-row" data-action="outline" onClick={close}>
                    <i><Icon name="menu" /></i>
                    <span><b>{outlineOpen ? "Hide project outline" : "Project outline"}</b><small>Structure, skin, and civics</small></span>
                    <Icon name="right" />
                  </button>
                )}
                <button type="button" role="menuitem" className="v33-dock-row" data-action="project-settings" onClick={close}>
                  <i><Icon name="settings" /></i>
                  <span><b>Project settings</b><small>Simulation, rules, and layout</small></span>
                  <Icon name="right" />
                </button>
                <AppLink role="menuitem" className="v33-dock-row" href={pageUrl("agents")} onClick={close}>
                  <i><Icon name="agent" /></i>
                  <span><b>Agents</b><small>Directory and profiles</small></span>
                  <Icon name="right" />
                </AppLink>
                <AppLink role="menuitem" className="v33-dock-row" href={pageUrl("library")} onClick={close}>
                  <i><Icon name="library" /></i>
                  <span><b>Library</b><small>Worlds, teams, and tools</small></span>
                  <Icon name="right" />
                </AppLink>
                <AppLink role="menuitem" className="v33-dock-row" href={pageUrl("about")} onClick={close}>
                  <i><Icon name="book" /></i>
                  <span><b>About</b><small>How Noopolis works</small></span>
                  <Icon name="right" />
                </AppLink>
              </div>
              <div className="v33-dock-group">
                <button type="button" role="menuitem" className="v33-dock-row" data-action="app-settings" data-id="providers" onClick={close}>
                  <i><Icon name="nodes" /></i>
                  <span><b>Providers &amp; models</b><small>Local, custom, and hosted LLMs</small></span>
                  <Icon name="right" />
                </button>
                <button type="button" role="menuitem" className="v33-dock-row" data-action="open-folder" onClick={close}>
                  <i><Icon name="open" /></i>
                  <span><b>Open folder</b><small>Load a local project directory</small></span>
                  <Icon name="right" />
                </button>
                <button type="button" role="menuitem" className="v33-dock-row" onClick={() => { close(); openExportSheet(); }}>
                  <i><Icon name="export" /></i>
                  <span><b>Export project</b><small>Design, project ZIP or GitHub</small></span>
                  <Icon name="right" />
                </button>
                <button type="button" role="menuitem" className="v33-dock-row" data-action="send-github" onClick={close}>
                  <i><Icon name="code" /></i>
                  <span><b>Send to GitHub</b><small>Review and publish changes</small></span>
                  <Icon name="right" />
                </button>
              </div>
              <div className="v33-dock-foot">
                <AppLink role="menuitem" className="v33-dock-pill" href={projectsUrl()} onClick={close}>
                  <Icon name="left" />
                  <span>My projects</span>
                </AppLink>
                <AppLink role="menuitem" className="v33-dock-pill" href={pageUrl("home") + "#saved-projects"} onClick={close}>
                  <Icon name="layers" />
                  <span>Saved projects</span>
                </AppLink>
              </div>
            </div>
          </div>,
          document.querySelector("#app") ?? document.body,
        )}
    </div>
  );
}
