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

// My projects returns to the Projects landing page.
const projectsUrl = (): string => pageUrl("home");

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
  const openFind = (): void => {
    close();
    document.querySelector<HTMLButtonElement>('[data-v33-tool="find"]')?.click();
  };
  const openMeasure = (): void => {
    close();
    document.querySelector<HTMLButtonElement>('[data-v33-tool="measure"]')?.click();
  };
  const districts = project.teams.filter((team) => team.id !== project.rootGroupId && team.groupType === "district").length;
  const homes = project.teams.filter((team) => team.id !== project.rootGroupId && team.groupType === "household").length;
  const places = project.teams.filter((team) => team.id !== project.rootGroupId && team.groupType !== "district" && team.groupType !== "household").length;
  const summaryParts = [
    districts > 0 ? `${districts} ${districts === 1 ? "district" : "districts"}` : "",
    project.people.length > 0 ? `${project.people.length} ${project.people.length === 1 ? "person" : "people"}` : "",
    homes > 0 ? `${homes} ${homes === 1 ? "home" : "homes"}` : "",
    places > 0 ? `${places} ${places === 1 ? "place" : "places"}` : "",
  ].filter(Boolean);
  const subtitle = summaryParts.length > 0 ? summaryParts.join(" · ") : "Project menu";
  const toolCount = new Set(project.people.flatMap((person) => person.tools.map((tool) => tool.name))).size;
  const minutesPerTick = typeof project.liveSession?.minutesPerTick === "number" ? project.liveSession.minutesPerTick : 5;
  const stepSeconds = Math.round(minutesPerTick * 60);
  const clockSummary = stepSeconds >= 60
    ? `${Math.round(stepSeconds / 60)} min steps · Weather and day cycle on`
    : `${stepSeconds} s steps · Weather and day cycle on`;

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
                <small>{subtitle}</small>
              </div>
              <button type="button" className="v33-dock-close" aria-label="Close project menu" onClick={close}>
                <Icon name="x" />
              </button>
            </header>
            <div className="v33-dock-body">
              <div className="v33-dock-group">
                {ui.page === "map" ? (
                  <button type="button" role="menuitem" className="v33-dock-row" data-project-nav="people-places" onClick={openFind}>
                    <i><Icon name="search" /></i>
                    <span><b>People &amp; places</b><small>Find someone or open a place</small></span>
                    <Icon name="right" />
                  </button>
                ) : (
                  <AppLink role="menuitem" className="v33-dock-row" href={pageUrl("agents")} onClick={close}>
                    <i><Icon name="search" /></i>
                    <span><b>People &amp; places</b><small>Find someone or open a place</small></span>
                    <Icon name="right" />
                  </AppLink>
                )}
                <button type="button" role="menuitem" className="v33-dock-row" data-action="project-settings" data-project-nav="world-rules" onClick={close}>
                  <i><Icon name="clock" /></i>
                  <span><b>World rules &amp; clock</b><small>{clockSummary}</small></span>
                  <Icon name="right" />
                </button>
              </div>
              <div className="v33-dock-group v33-pm-tools">
                <div className="v33-pm-tools-head">
                  <strong>Installed tools</strong>
                  <AppLink role="menuitem" className="v33-pm-all-tools" href={pageUrl("library")} onClick={close}>
                    <span>All tools</span>
                    <Icon name="right" />
                  </AppLink>
                </div>
                <div className="v33-pm-tools-grid">
                  <AppLink role="menuitem" className="v33-pm-tool-card" href={pageUrl("library")} onClick={close}>
                    <span className="v33-pm-tool-art" data-art="bank" aria-hidden="true" />
                    <b>Installed tools</b>
                    <small>{toolCount > 0 ? `${toolCount} ${toolCount === 1 ? "tool" : "tools"} · Installed` : "Browse library"}</small>
                  </AppLink>
                  <button type="button" role="menuitem" className="v33-pm-tool-card" onClick={openMeasure}>
                    <span className="v33-pm-tool-art" data-art="vitals" aria-hidden="true" />
                    <b>Measure &amp; vitals</b>
                    <small>Live log · Probes</small>
                  </button>
                </div>
              </div>
              <div className="v33-dock-group">
                <button type="button" role="menuitem" className="v33-dock-row" onClick={() => { close(); openExportSheet(); }}>
                  <i><Icon name="export" /></i>
                  <span><b>Export project</b><small>Editable design or project files</small></span>
                  <Icon name="right" />
                </button>
              </div>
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
