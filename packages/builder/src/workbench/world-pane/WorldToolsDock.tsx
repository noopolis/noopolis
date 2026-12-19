// V33 World Tools Bar (Find, Build, Measure) with downward-anchored control panels.
// Keeps full pointer pass-through over empty canvas and preserves every existing Builder tool.
import * as React from "react";
import type { Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";
import { computeDockAnchor, type DockAnchorStyle, type ProjectView } from "../shared/index.ts";
import { buildWorldDirectory, filterWorldDirectory, type FindFilter, type WorldToolId } from "./world-tools.ts";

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
  target.click();
  return true;
}

export function WorldToolsDock({ project, ui }: WorldToolsDockProps): React.JSX.Element {
  const [active, setActive] = React.useState<WorldToolId | null>(null);
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<FindFilter>("all");
  const [anchor, setAnchor] = React.useState<DockAnchorStyle | null>(null);
  const barRef = React.useRef<HTMLDivElement>(null);
  const panelRef = React.useRef<HTMLElement>(null);
  const searchRef = React.useRef<HTMLInputElement>(null);

  const directory = React.useMemo(() => buildWorldDirectory(project), [project]);
  const matches = React.useMemo(() => filterWorldDirectory(directory, filter, query), [directory, filter, query]);
  const placeCount = React.useMemo(
    () => project.teams.filter((team) => team.id !== project.rootGroupId).length,
    [project],
  );

  const measure = React.useCallback((): void => {
    const bar = barRef.current;
    if (!bar) return;
    const rect = bar.getBoundingClientRect();
    const mapPanel = bar.closest<HTMLElement>(".map-panel");
    const liveStrip = mapPanel?.querySelector<HTMLElement>(".live-strip:not([hidden])")?.getBoundingClientRect();
    const maxBottom = liveStrip ? liveStrip.top - 10 : window.innerHeight - 76;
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
      const prev = active;
      setActive(null);
      barRef.current?.querySelector<HTMLButtonElement>(`[data-v33-tool="${prev}"]`)?.focus({ preventScroll: true });
    };
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target instanceof Node ? event.target : null;
      if (!target) return;
      if (barRef.current?.contains(target) || panelRef.current?.contains(target)) return;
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
  const toggle = (id: WorldToolId): void => setActive((prev) => (prev === id ? null : id));

  const mapPanel = barRef.current?.closest<HTMLElement>(".map-panel") ?? null;
  const hasMapFinder = !!mapPanel?.querySelector(".city-place-locator");
  const hasIntervene = !!mapPanel?.querySelector('[data-city-panel="act"] > *');
  const hasTrends = !!mapPanel?.querySelector(".world-kpis-expand");
  const trendsExpanded = mapPanel?.querySelector(".world-kpis-expand")?.getAttribute("aria-expanded") === "true";

  return (
    <div className={"v33-tools-host" + (active ? " is-open" : "")} data-v33-open-tool={active ?? undefined}>
      <nav ref={barRef} className="v33-tools-bar" aria-label="World tools">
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
      </nav>

      {active && (
        <section
          ref={panelRef}
          className={"v33-dock-panel v33-tool-dock v33-tool-dock-" + active}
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
                <small className="v33-dock-caption">
                  {query ? `${matches.length} ${matches.length === 1 ? "match" : "matches"}` : `${project.people.length} people · ${placeCount} places`}
                </small>
                {matches.length === 0 ? (
                  <p className="v33-dock-empty">No matching people or places.</p>
                ) : (
                  <div className="v33-dock-group">
                    {matches.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        className="v33-dock-row"
                        data-action={entry.action}
                        data-id={entry.id}
                        data-mention-label={entry.name}
                        onClick={close}
                      >
                        <i><Icon name={entry.kind === "person" ? "person" : "home"} /></i>
                        <span><b>{entry.name}</b><small>{entry.detail}</small></span>
                        <Icon name="right" />
                      </button>
                    ))}
                  </div>
                )}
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
                <button type="button" className="v33-dock-pill is-accent" data-action="shelf" onClick={close}>
                  <Icon name="plus" />
                  <span>Add to world</span>
                </button>
              </div>
            </>
          )}

          {active === "build" && (
            <>
              <header className="v33-dock-head">
                <div className="v33-dock-titles">
                  <strong>Build</strong>
                  <small>{project.name} · Add and edit</small>
                </div>
                <button type="button" className="v33-dock-close" aria-label="Close Build" onClick={close}>
                  <Icon name="x" />
                </button>
              </header>
              <div className="v33-dock-body">
                <div className="v33-dock-group">
                  <button type="button" className="v33-dock-row" data-action="shelf" onClick={close}>
                    <i><Icon name="plus" /></i>
                    <span><b>Add to society</b><small>People, groups, places, and tools</small></span>
                    <Icon name="right" />
                  </button>
                  <button
                    type="button"
                    className="v33-dock-row"
                    data-action="world-mode"
                    data-id={ui.worldBuilderOpen ? "live" : "edit"}
                    aria-pressed={!!ui.worldBuilderOpen}
                    onClick={close}
                  >
                    <i><Icon name="edit" /></i>
                    <span>
                      <b>{ui.worldBuilderOpen ? "Exit Edit world" : "Edit world"}</b>
                      <small>{ui.worldBuilderOpen ? "Resume live simulation" : "Place buildings and edit land"}</small>
                    </span>
                    <Icon name="right" />
                  </button>
                  <button type="button" className="v33-dock-row" data-action="government" onClick={close}>
                    <i><Icon name="document" /></i>
                    <span><b>Government &amp; rules</b><small>Civic seats, roles, and laws</small></span>
                    <Icon name="right" />
                  </button>
                  {hasIntervene && (
                    <button
                      type="button"
                      className="v33-dock-row"
                      onClick={() => {
                        close();
                        clickInWorld(barRef.current, '[data-action="world-mode"][data-id="edit"]');
                      }}
                    >
                      <i><Icon name="road" /></i>
                      <span><b>Close road or walkway</b><small>Street interventions while paused or live</small></span>
                      <Icon name="right" />
                    </button>
                  )}
                  <button type="button" className="v33-dock-row" data-action="outline" onClick={close}>
                    <i><Icon name="layers" /></i>
                    <span><b>Project outline</b><small>Skin, behavior, and hierarchy</small></span>
                    <Icon name="right" />
                  </button>
                </div>
              </div>
            </>
          )}

          {active === "measure" && (
            <>
              <header className="v33-dock-head">
                <div className="v33-dock-titles">
                  <strong>Measure</strong>
                  <small>{project.name} · Live data and trends</small>
                </div>
                <button type="button" className="v33-dock-close" aria-label="Close Measure" onClick={close}>
                  <Icon name="x" />
                </button>
              </header>
              <div className="v33-dock-body">
                <div className="v33-dock-group">
                  {hasTrends && (
                    <button
                      type="button"
                      className="v33-dock-row"
                      aria-pressed={trendsExpanded}
                      onClick={() => {
                        close();
                        clickInWorld(barRef.current, ".world-kpis-expand");
                      }}
                    >
                      <i><Icon name="vitals" /></i>
                      <span>
                        <b>{trendsExpanded ? "Hide live trends" : "Live trends"}</b>
                        <small>Travelling, in-place, and vehicle sparklines</small>
                      </span>
                      <Icon name="right" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="v33-dock-row"
                    onClick={() => {
                      close();
                      clickInWorld(barRef.current, ".live-timeline-toggle");
                    }}
                  >
                    <i><Icon name="timeline" /></i>
                    <span><b>Timeline tracks</b><small>Scrub movement, weather, and events</small></span>
                    <Icon name="right" />
                  </button>
                  <button
                    type="button"
                    className="v33-dock-row"
                    onClick={() => {
                      close();
                      clickInWorld(barRef.current, ".live-events");
                    }}
                  >
                    <i><Icon name="alert" /></i>
                    <span><b>Events console</b><small>Inspect every recorded simulation event</small></span>
                    <Icon name="right" />
                  </button>
                  <button
                    type="button"
                    className="v33-dock-row"
                    onClick={() => {
                      close();
                      clickInWorld(barRef.current, ".live-clock");
                    }}
                  >
                    <i><Icon name="clock" /></i>
                    <span><b>Session activity</b><small>Feed, people, transit, weather, and systems</small></span>
                    <Icon name="right" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
