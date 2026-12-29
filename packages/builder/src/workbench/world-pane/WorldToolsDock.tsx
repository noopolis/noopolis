// V33 World Tools Bar (Find, Build, Measure) with downward-anchored control panels.
// Keeps full pointer pass-through over empty canvas and preserves every existing Builder tool.
import * as React from "react";
import { sceneLayout, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";
import { cityLandmarkSites } from "../../worlds/contract/index.ts";
import {
  computeDockAnchor, groupIcon, Portrait, startBuilding, useBuilding, useBuildSurface,
  type DockAnchorStyle, type ProjectView,
} from "../shared/index.ts";
import { BuildDock } from "./BuildDock.tsx";
import { MeasureDock, OPEN_MEASURE_EVENT, type MeasureRequest } from "./MeasureDock.tsx";
import { SystemsHost } from "./SystemsPanel.tsx";
import { useClockLift } from "./clock-lift.ts";
import { useInstrumentReadings } from "./use-instrument-readings.ts";
import { IncidentResults } from "./IncidentResults.tsx";
import { BuildingBar } from "./BuildingBar.tsx";
import {
  buildWorldDirectory, filterWorldDirectory, readRecentDirectory, recentWorldDirectory, recordRecentDirectory,
  type DirectoryEntry, type FindFilter, type WorldToolId,
} from "./world-tools.ts";

export interface WorldToolsDockProps {
  project: Society;
  ui: ProjectView;
}

const TOOLS: readonly { id: WorldToolId; label: string; icon: IconName }[] = [
  { id: "find", label: "Find", icon: "search" },
  { id: "build", label: "Build", icon: "cube" },
  { id: "measure", label: "Measure", icon: "vitals" },
];

const FILTERS: readonly { id: FindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "people", label: "People" },
  { id: "places", label: "Places" },
];

function clickInWorld(root: HTMLElement | null, selector: string): boolean {
  const pane = root?.closest<HTMLElement>(".map-panel");
  const target = pane?.querySelector<HTMLElement>(selector);
  if (!target) return false;
  if (target instanceof HTMLButtonElement && target.disabled && selector === ".world-kpis-expand") {
    target.dataset["wantExpanded"] = target.dataset["wantExpanded"] === "true" ? "false" : "true";
    return true;
  }
  target.click();
  return true;
}

export function WorldToolsDock({ project, ui }: WorldToolsDockProps): React.JSX.Element {
  const [active, setActive] = React.useState<WorldToolId | null>(null);
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<FindFilter>("all");
  const [anchor, setAnchor] = React.useState<DockAnchorStyle | null>(null);
  const [dismissSystems, setDismissSystems] = React.useState(0);
  const [recentIds, setRecentIds] = React.useState<string[]>(() => readRecentDirectory(project.id));
  const barRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    setRecentIds(readRecentDirectory(project.id));
  }, [project.id]);

  const placeIds = React.useMemo(() => project.teams.filter((team) => team.id !== project.rootGroupId).map((team) => team.id), [project]);
  useClockLift();
  const [side, setSide] = React.useState(false);
  const [request, setRequest] = React.useState<MeasureRequest | null>(null);
  React.useEffect(() => {
    // Systems and other panels open the instrument library here through one window event.
    const onOpen = (event: Event): void => {
      const view = event instanceof CustomEvent && event.detail?.view === "library" ? "library" : "readings";
      setRequest((prev) => ({ view, nonce: (prev?.nonce ?? 0) + 1 }));
      setActive("measure");
    };
    window.addEventListener(OPEN_MEASURE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_MEASURE_EVENT, onOpen);
  }, []);
  const readings = useInstrumentReadings(project.id, active === "measure", placeIds);
  const directory = React.useMemo(() => buildWorldDirectory(project), [project]);
  const recentMatches = React.useMemo(
    () => (query.trim() ? [] : recentWorldDirectory(directory, recentIds, filter)),
    [directory, recentIds, filter, query],
  );
  const recentSet = React.useMemo(() => new Set(recentMatches.map((entry) => entry.id)), [recentMatches]);
  const matches = React.useMemo(
    () => filterWorldDirectory(directory, filter, query).filter((entry) => !recentSet.has(entry.id)),
    [directory, filter, query, recentSet],
  );
  const [activeLandmarkId, setActiveLandmarkId] = React.useState<string | null>(null);
  const [dismissedLandmarkId, setDismissedLandmarkId] = React.useState<string | null>(null);
  const landmarkSites = React.useMemo(() => cityLandmarkSites(sceneLayout(project)), [project]);
  const activeLandmark = React.useMemo(
    () => (activeLandmarkId && activeLandmarkId !== dismissedLandmarkId
      ? landmarkSites.find((site) => site.id === activeLandmarkId) ?? null
      : null),
    [activeLandmarkId, dismissedLandmarkId, landmarkSites],
  );
  React.useEffect(() => {
    const onLandmark = (event: Event): void => {
      const id = event instanceof CustomEvent && typeof event.detail === "string" ? event.detail : null;
      setActiveLandmarkId(id);
      if (id) setDismissedLandmarkId(null);
    };
    window.addEventListener("noopolis:city-landmark", onLandmark);
    return () => window.removeEventListener("noopolis:city-landmark", onLandmark);
  }, []);
  const placeCount = React.useMemo(
    () => directory.filter((entry) => entry.kind === "place").length,
    [directory],
  );
  React.useEffect(() => {
    const selectedId = ui.selected;
    if (!ui.inspectorOpen || !selectedId) return;
    if (!directory.some((entry) => entry.id === selectedId)) return;
    setRecentIds((prev) => (prev[0] === selectedId ? prev : recordRecentDirectory(project.id, selectedId, prev)));
  }, [project.id, ui.inspectorOpen, ui.selected, directory]);

  const measure = React.useCallback((): void => {
    const bar = barRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const mapPanel = bar.closest<HTMLElement>(".map-panel");
    const topbar = document.querySelector<HTMLElement>(".v33-topbar")?.getBoundingClientRect();
    const liveStrip = (mapPanel?.querySelector<HTMLElement>(".live-strip:not([hidden])")
      ?? document.querySelector<HTMLElement>(".live-strip:not([hidden])"))?.getBoundingClientRect();
    const minTop = topbar && topbar.height > 0 ? Math.ceil(topbar.bottom) : undefined;
    const maxBottom = liveStrip && liveStrip.height > 0 ? liveStrip.top - 10 : window.innerHeight - 76;
    setAnchor(
      computeDockAnchor({
        trigger: {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        panelWidth: Math.max(336, Math.round(rect.width)),
        direction: "down",
        align: "start",
        ...(minTop !== undefined ? { minTop } : {}),
        maxBottom,
      }),
    );
  }, []);

  React.useLayoutEffect(() => {
    if (!active) return;
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [active, measure]);

  React.useEffect(() => {
    if (active === "find") searchRef.current?.focus({ preventScroll: true });
  }, [active]);

  React.useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      if (document.querySelector("#dialog[open], .street-place-finder[open]")) return;
      event.preventDefault();
      event.stopPropagation();
      const prev = active, at = document.activeElement;
      // Focus goes back to the tool only from the tools themselves; a control the user moved to keeps it.
      const ours = !at || at === document.body || !!barRef.current?.contains(at) || !!panelRef.current?.contains(at);
      setActive(null);
      if (ours) barRef.current?.querySelector<HTMLButtonElement>(`[data-v33-tool="${prev}"]`)?.focus({ preventScroll: true });
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target instanceof Node ? event.target : null;
      if (!target) return;
      if (barRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      // The Building bar stands in for the tools bar in build mode: its Systems and Done close the panel themselves.
      if (target instanceof Element && target.closest(".v33-building-bar")) return;
      setActive(null);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [active]);

  const close = (): void => setActive(null);
  // Build mode keeps playback paused and locked while Build or any Systems sheet is open.
  const building = useBuilding();
  React.useEffect(() => {
    if (active === "build" && !building) startBuilding("build");
  }, [active, building]);
  useBuildSurface(active === "build", close);
  useBuildSurface(building === "systems" && active === "measure", close);
  const buildingBar = ui.governmentOpen ? "government" : building === "systems" && (!active || active === "measure") ? "systems" : null;
  const toggle = (id: WorldToolId): void => setActive((prev) => (prev === id ? null : id));
  const selectDirectoryEntry = (entry: DirectoryEntry): void => {
    setRecentIds((prev) => recordRecentDirectory(project.id, entry.id, prev));
    setDismissSystems((n) => n + 1);
    close();
  };
  const openProjectMenu = (): void => {
    close();
    document.querySelector<HTMLButtonElement>(".v33-project-trigger")?.click();
  };

  const mapPanel = barRef.current?.closest<HTMLElement>(".map-panel") ?? null;
  const hasMapFinder = !!mapPanel?.querySelector(".city-place-locator");
  const hasIntervene = !!mapPanel?.querySelector('[data-city-panel="act"] > *');
  const kpiExpand = mapPanel?.querySelector<HTMLElement>(".world-kpis-expand");
  const hasTrends = !!kpiExpand;
  const trendsExpanded = kpiExpand?.getAttribute("aria-expanded") === "true" || kpiExpand?.dataset["wantExpanded"] === "true";

  const renderEntry = (entry: DirectoryEntry, recent = false): React.JSX.Element => (
    <button
      key={(recent ? "recent-" : "") + entry.id}
      type="button"
      className="v33-dock-row"
      data-action={entry.action}
      data-id={entry.id}
      data-mention-label={entry.name}
      data-recent={recent ? "true" : undefined}
      onClick={() => selectDirectoryEntry(entry)}
    >
      <i className={entry.kind === "person" ? "v33-find-avatar" : undefined}>
        {entry.person
          ? <Portrait agent={entry.person} society={project} />
          : <Icon name={entry.landmark ? "compass" : entry.team ? groupIcon(entry.team) : "home"} />}
      </i>
      <span><b>{entry.name}</b><small>{entry.detail}</small></span>
      <Icon name="right" />
    </button>
  );

  return (
    <div className={"v33-tools-host" + (active ? " is-open" : "")} data-v33-open-tool={active ?? undefined} data-v33-side={active === "measure" && side ? "true" : undefined}>
      <SystemsHost project={project} inspectorOpen={ui.inspectorOpen} selected={ui.selected ?? undefined} dismissNonce={dismissSystems} />
      {(!active && ui.governmentOpen) || buildingBar === "systems" ? <BuildingBar project={project} open={buildingBar ?? "government"} /> : <nav ref={barRef} className="v33-tools-bar" aria-label="World tools">
        {TOOLS.map(({ id, label, icon }) => {
          const open = active === id;
          const engaged = open || (id === "build" && (!!ui.worldBuilderOpen || !!ui.shelf || !!ui.governmentOpen));
          return (
            <button
              key={id}
              type="button"
              className={"v33-tool-btn v33-tool-" + id}
              data-v33-tool={id}
              aria-pressed={engaged}
              aria-expanded={open}
              onClick={() => toggle(id)}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>}

      {active && (
        <section
          ref={panelRef}
          className={"v33-dock-panel v33-tool-dock v33-tool-dock-" + active + (active === "measure" && side ? " v33-tool-dock-side" : "")}
          role="region"
          aria-label={active === "find" ? "Find people and places" : active === "build" ? "Build tools" : "Measure and activity"}
          data-dock-direction="down"
          style={anchor ? { left: anchor.left, top: anchor.top, width: anchor.width, maxHeight: anchor.maxHeight } : undefined}
        >
          {active === "find" && (
            <>
              <div className="v33-find-query">
                <div className="v33-find-input-wrap">
                  <Icon name="search" />
                  <input
                    ref={searchRef}
                    type="search"
                    value={query}
                    aria-label="Search people or places"
                    placeholder="Search people or places by name"
                    onChange={(event) => setQuery(event.currentTarget.value)}
                  />
                  {query && (
                    <button type="button" className="v33-find-clear" onClick={() => setQuery("")}>
                      Clear
                    </button>
                  )}
                </div>
                <button type="button" className="v33-dock-close" aria-label="Close Find" onClick={close}>
                  <Icon name="x" />
                </button>
              </div>
              <div className="v33-find-filters" role="group" aria-label="Filter directory">
                {FILTERS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="v33-dock-body v33-find-results">
                {!query && recentMatches.length > 0 && (
                  <>
                    <small className="v33-dock-caption">Recently viewed</small>
                    <div className="v33-dock-group" data-find-recent="">
                      {recentMatches.map((entry) => renderEntry(entry, true))}
                    </div>
                  </>
                )}
                <IncidentResults projectId={project.id} query={query} peopleOnly={filter === "people"} matches={matches.length} close={close}>
                  {count => <>
                    <small className="v33-dock-caption">
                      {query ? `${count} ${count === 1 ? "match" : "matches"}` : `${project.people.length} people · ${placeCount} places`}
                    </small>
                    {count === 0 && !recentMatches.length && <p className="v33-dock-empty">No matching people or places.</p>}
                  </>}
                </IncidentResults>
                {matches.length > 0 ? (
                  <div className="v33-dock-group">
                    {matches.map((entry) => renderEntry(entry))}
                  </div>
                ) : null}
              </div>
              <div className="v33-dock-foot">
                {hasMapFinder && (
                  <button
                    type="button"
                    className="v33-dock-pill"
                    onClick={() => {
                      close();
                      clickInWorld(barRef.current, ".city-place-locator");
                    }}
                  >
                    <Icon name="map" />
                    <span>Open map finder</span>
                  </button>
                )}
                <button
                  type="button"
                  className="v33-dock-pill"
                  data-find-project-menu=""
                  onClick={openProjectMenu}
                >
                  <Icon name="layers" />
                  <span>Project menu</span>
                </button>
                <button type="button" className="v33-dock-pill is-accent" data-action="shelf" onClick={close}>
                  <Icon name="plus" />
                  <span>Add to world</span>
                </button>
              </div>
            </>
          )}

          {active === "build" && (
            <BuildDock project={project} ui={ui} hasIntervene={hasIntervene} close={close}
              intervene={() => clickInWorld(barRef.current, '[data-action="world-mode"][data-id="edit"]')} />
          )}

          {active === "measure" && (
            <MeasureDock project={project} selected={ui.selected} store={readings.store} close={close}
              press={(selector) => clickInWorld(barRef.current, selector)} hasTrends={hasTrends} trendsExpanded={trendsExpanded} request={request} onSide={setSide} />
          )}
        </section>
      )}
      {!active && activeLandmark && (
        <aside className="v33-landmark-note" role="status" aria-label={activeLandmark.name} data-landmark-id={activeLandmark.id}>
          <div className="v33-landmark-head">
            <Icon name="compass" />
            <strong>{activeLandmark.name}</strong>
            <span className="v33-landmark-tag">Conjectural</span>
            <button
              type="button"
              className="v33-dock-close"
              aria-label="Dismiss landmark note"
              onClick={() => setDismissedLandmarkId(activeLandmark.id)}
            >
              <Icon name="x" />
            </button>
          </div>
          <p>{activeLandmark.note}</p>
        </aside>
      )}
    </div>
  );
}
