// V34 Scene (Option B) single-screen New simulation stage: full-bleed city/scene backdrop, bottom-anchored title +
// facts + one Start CTA + Options popover + horizontal filmstrip covering all real cities, picks, Empty town, orgs & teams.
import * as React from "react";
import { startSimulation, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { Action, Icon } from "@noopolis/ui/react";
import { startAreas } from "../../worlds/contract/index.ts";
import type { ViewState } from "../shared/index.ts";
import type { CreateProject } from "./NewSimulation.tsx";
import { buildSceneItems, initialSceneId, type SceneItem } from "./scene-items.ts";
import { startClockLine, startSummary, useSessionClock } from "./setup-start.ts";
import { cityStarts, defaultName, TEMPLATE } from "./start-choices.ts";

export interface SceneStartProps {
  data: LibraryWorkspace;
  ui: ViewState;
  onCreate: CreateProject;
}

type KindFilter = "all" | "cities" | "scenes" | "orgs";

function matchesFilter(item: SceneItem, filter: KindFilter, query: string): boolean {
  if (filter === "cities" && !item.city) return false;
  if (filter === "scenes" && item.eyebrow !== "Scene" && item.id !== "") return false;
  if (filter === "orgs" && item.kind !== "organization" && item.kind !== "team") return false;
  const q = query.trim().toLowerCase();
  return !q || item.keywords.includes(q) || item.name.toLowerCase().includes(q);
}

export function SceneStart({ data, ui, onCreate }: SceneStartProps): React.JSX.Element {
  const items = React.useMemo(() => buildSceneItems(data), [data]);
  const [selectedId, setSelectedId] = React.useState(() => initialSceneId(items, ui.start));
  const [customName, setCustomName] = React.useState("");
  const [residentsMode, setResidentsMode] = React.useState<"populated" | "empty">("populated");
  const [cityStartId, setCityStartId] = React.useState<string>("");
  const [areaId, setAreaId] = React.useState("");
  const [optionsOpen, setOptionsOpen] = React.useState(false);
  const [filter, setFilter] = React.useState<KindFilter>("all");
  const [query, setQuery] = React.useState("");
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const optionsBtnRef = React.useRef<HTMLButtonElement>(null);
  const stripWrapRef = React.useRef<HTMLDivElement>(null);
  const stripRef = React.useRef<HTMLDivElement>(null);
  const [stripScroll, setStripScroll] = React.useState({ left: false, right: false });

  // Sync initial selection if route switches directly between society / organization / team.
  React.useEffect(() => {
    const next = initialSceneId(items, ui.start);
    if (ui.start === "organization" || ui.start === "team" || ui.start === "organization-review" || ui.start === "team-review") {
      setSelectedId(next);
      setCustomName("");
      setResidentsMode("populated");
      setCityStartId("");
      setAreaId("");
    }
  }, [ui.start, items]);

  const active = items.find((item) => item.id === selectedId) ?? items[0]!;
  const cityOptions = React.useMemo(() => (active.city ? cityStarts(active.city) : []), [active.city]);
  const hasPopulatedChoice = active.city ? cityOptions.length > 0 : Boolean(active.templateId);
  const effectivePopulated = hasPopulatedChoice && residentsMode === "populated";
  const activePreset = active.city
    ? (effectivePopulated ? (cityOptions.find((s) => s.id === cityStartId) ?? cityOptions[0]) : undefined)
    : (effectivePopulated ? active.preset : undefined);
  const areas = React.useMemo(() => (active.city ? startAreas(active.city.layout) : []), [active.city]);
  const activeArea = areas.find((a) => a.id === areaId);

  const design = React.useMemo(() => {
    if (activePreset?.design) return activePreset.design;
    if (active.templateId && effectivePopulated) return active.design;
    return startSimulation("Untitled simulation", active.kind, active.worldId, areaId || undefined);
  }, [active, activePreset, effectivePopulated, areaId]);

  const clock = useSessionClock(design);
  const defaultTitle = active.id === ""
    ? "Empty town"
    : active.city
      ? (effectivePopulated && activePreset ? activePreset.name : activeArea?.name ?? active.city.name)
      : active.templateId && effectivePopulated
        ? active.name
        : defaultName(active.worldId ? active.name : undefined, undefined);
  const activeDisplayTitle = active.city
    ? (effectivePopulated && activePreset ? activePreset.name : activeArea?.name ?? active.city.name)
    : active.id === ""
      ? "Empty town"
      : active.name;
  const activeShortLabel = active.city
    ? (effectivePopulated && activePreset ? activePreset.name : activeArea?.name ?? active.city.name).split(",")[0]!.split("(")[0]!.trim()
    : active.shortName;
  const displayName = customName.trim() || activeDisplayTitle;
  const launchName = customName.trim() || defaultTitle;
  const startBtnLabel = customName.trim() || activeShortLabel;

  const population = startSummary(active.kind, design);
  const placeCount = design.teams.length - 1;
  const factsLine = design.people.length === 0
    ? `Empty map · ${active.description}`
    : `${population}${placeCount > 0 ? ` · ${placeCount} ${placeCount === 1 ? "place" : "places"}` : ""}`;

  const visibleStrip = React.useMemo(
    () => items.filter((item) => matchesFilter(item, filter, query)),
    [items, filter, query],
  );
  const hasFilter = filter !== "all" || query.trim() !== "";
  const activeInVisible = visibleStrip.some((item) => item.id === active.id);
  const canLaunch = visibleStrip.length > 0 && activeInVisible;

  function clearFilter(): void {
    setFilter("all");
    setQuery("");
  }

  const syncStripScroll = React.useCallback((): void => {
    const el = stripRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setStripScroll((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  React.useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    syncStripScroll();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncStripScroll);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [visibleStrip.length, syncStripScroll]);

  // Translate ordinary vertical mouse wheel over the full filmstrip into horizontal scroll.
  React.useEffect(() => {
    const wrap = stripWrapRef.current;
    if (!wrap) return;
    const onWheel = (event: WheelEvent): void => {
      const el = stripRef.current;
      if (!el || el.scrollWidth <= el.clientWidth + 2) return;
      if (Math.abs(event.deltaY) >= Math.abs(event.deltaX) && event.deltaY !== 0) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
        syncStripScroll();
      }
    };
    wrap.addEventListener("wheel", onWheel, { passive: false });
    return () => wrap.removeEventListener("wheel", onWheel);
  }, [syncStripScroll]);

  function scrollStripBy(dir: -1 | 1): void {
    const el = stripRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(180, Math.round(el.clientWidth * 0.72)), behavior: "smooth" });
  }

  function selectItem(item: SceneItem): void {
    setSelectedId(item.id);
    setCustomName("");
    setResidentsMode(item.preset || item.templateId ? "populated" : "empty");
    setCityStartId(item.city ? (cityStarts(item.city)[0]?.id ?? "") : "");
    setAreaId("");
  }

  function launch(event?: React.FormEvent): void {
    event?.preventDefault();
    if (!canLaunch) return;
    if (activePreset) {
      const tpl = activePreset.id.startsWith(TEMPLATE) ? activePreset.id.slice(TEMPLATE.length) : activePreset.id;
      onCreate(launchName, active.kind, "", tpl);
    } else if (active.templateId && effectivePopulated) {
      onCreate(launchName, active.kind, "", active.templateId);
    } else {
      onCreate(launchName, active.kind, active.worldId, undefined, areaId || undefined);
    }
  }

  function openRename(): void {
    setOptionsOpen(true);
    requestAnimationFrame(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    });
  }

  // Move focus inside Options popover when opened via the normal Options button.
  React.useEffect(() => {
    if (!optionsOpen) return;
    const frame = requestAnimationFrame(() => {
      if (!document.activeElement?.closest("#v34-options-popover")) {
        nameInputRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [optionsOpen]);

  // Escape closes Options popover first (restoring focus to Options), or cancels back to Welcome.
  React.useEffect(() => {
    function onKey(event: KeyboardEvent): void {
      if (event.key !== "Escape") return;
      if (document.querySelector("#dialog[open], .search-modal-backdrop")) return;
      if (optionsOpen) {
        event.preventDefault();
        event.stopPropagation();
        setOptionsOpen(false);
        optionsBtnRef.current?.focus({ preventScroll: true });
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [optionsOpen]);

  const activeStripIdx = Math.max(0, visibleStrip.findIndex((each) => each.id === active.id));

  function onStripKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    if (!visibleStrip.length) return;
    event.preventDefault();
    const idx = visibleStrip.findIndex((each) => each.id === active.id);
    const nextIdx = event.key === "Home"
      ? 0
      : event.key === "End"
        ? visibleStrip.length - 1
        : idx < 0
          ? (event.key === "ArrowRight" ? 0 : visibleStrip.length - 1)
          : event.key === "ArrowRight"
            ? Math.min(visibleStrip.length - 1, idx + 1)
            : Math.max(0, idx - 1);
    const nextItem = visibleStrip[nextIdx];
    if (nextItem) {
      selectItem(nextItem);
      const buttons = stripRef.current?.querySelectorAll<HTMLButtonElement>(".v34-strip-item");
      buttons?.[nextIdx]?.focus();
      buttons?.[nextIdx]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }

  const populatedCount = active.city
    ? ((activePreset ?? cityOptions[0])?.people ?? design.people.length)
    : active.design.people.length;

  return (
    <form id="blank-project" className="v34-stage-root" data-kind={active.kind} data-scene={active.id || "empty-town"} onSubmit={(event) => event.preventDefault()}>
      <div className="v34-stage-bg" aria-hidden="true">
        <img src={active.heroSrc} alt="" decoding="async" draggable={false} />
        <div className="v34-stage-scrim" />
      </div>

      <div className="v34-stage-main">
        <div className="v34-stage-hero">
          <div className="v34-stage-copy">
            <span className="v34-stage-eyebrow">{active.eyebrow.toUpperCase()} · {startClockLine(clock)}</span>
            <div className="v34-stage-title-row">
              <h1 id="starter-title" className="v34-stage-title" tabIndex={-1}>{displayName}</h1>
              <button type="button" className="v34-edit-chip" aria-label="Rename simulation" title="Rename simulation" onClick={openRename}>
                <Icon name="edit" />
              </button>
            </div>
            <p className="v34-stage-desc">{active.description}</p>
            <p className="v34-stage-facts" data-scene-facts="">{factsLine}</p>
          </div>

          <div className="v34-stage-actions">
            <button type="button" className="v34-primary-btn v34-start-cta" data-start-scene="" disabled={!canLaunch} onClick={() => launch()}>
              <span>{visibleStrip.length === 0 ? "No matching world" : !activeInVisible ? "Select a matching world" : `Start ${startBtnLabel}`}</span>
              {canLaunch && <Icon name="right" />}
            </button>
            <button
              ref={optionsBtnRef}
              type="button"
              className="v34-secondary-btn"
              aria-expanded={optionsOpen}
              aria-controls="v34-options-popover"
              onClick={() => setOptionsOpen((was) => !was)}
            >
              <Icon name="cog" />
              <span>Options</span>
            </button>
          </div>
        </div>

        <div ref={stripWrapRef} className="v34-filmstrip-wrap">
          {stripScroll.left && (
            <button
              type="button"
              className="v34-strip-arrow is-left"
              aria-label="Scroll worlds left"
              onClick={() => scrollStripBy(-1)}
            >
              <Icon name="left" />
            </button>
          )}
          <div
            ref={stripRef}
            className="v34-filmstrip"
            role="radiogroup"
            aria-label="Choose a world"
            onScroll={syncStripScroll}
            onKeyDown={onStripKeyDown}
          >
            {visibleStrip.map((item, i) => {
              const isSelected = item.id === active.id;
              return (
                <button
                  key={item.id || "empty-town"}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={i === activeStripIdx ? 0 : -1}
                  className={"v34-strip-item" + (isSelected ? " is-active" : "")}
                  data-scene-choice={item.id || "empty-town"}
                  onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
                  onClick={() => selectItem(item)}
                >
                  <img src={item.thumbSrc} alt="" decoding="async" draggable={false} />
                  <span>{item.shortName}</span>
                </button>
              );
            })}
            {!visibleStrip.length && (
              <div className="v34-strip-empty-row">
                <p className="v34-strip-empty">No world matches "{query}".</p>
                <button type="button" className="v34-quiet-btn" onClick={clearFilter}>Reset filter</button>
              </div>
            )}
          </div>
          {hasFilter && visibleStrip.length > 0 && !activeInVisible && (
            <div className="v34-strip-filter-bar">
              <span>Showing {visibleStrip.length} matching {visibleStrip.length === 1 ? "world" : "worlds"}</span>
              <button type="button" className="v34-quiet-btn" onClick={clearFilter}>Reset filter</button>
            </div>
          )}
          {stripScroll.right && (
            <button
              type="button"
              className="v34-strip-arrow is-right"
              aria-label="Scroll worlds right"
              onClick={() => scrollStripBy(1)}
            >
              <Icon name="right" />
            </button>
          )}
        </div>

        {optionsOpen && (
          <aside id="v34-options-popover" className="v34-popover pos-stage" role="dialog" aria-label="Start options">
            <div className="v34-popover-head">
              <strong>Start options</strong>
              <button
                type="button"
                className="v34-close-btn"
                aria-label="Close options"
                onClick={() => {
                  setOptionsOpen(false);
                  optionsBtnRef.current?.focus({ preventScroll: true });
                }}
              >
                <Icon name="x" />
              </button>
            </div>

            <label className="v34-inline-field">
              <span>Simulation name</span>
              <span className="v34-input-box">
                <input
                  ref={nameInputRef}
                  name="name"
                  type="text"
                  autoComplete="off"
                  maxLength={120}
                  placeholder={defaultTitle}
                  value={customName}
                  onChange={(event) => setCustomName(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
                  }}
                />
                <Icon name="edit" />
              </span>
            </label>

            {active.city && cityOptions.length > 0 && (
              <div className="v34-inline-field">
                <span>Residents</span>
                <div className="v34-seg" role="group" aria-label="Residents">
                  <button
                    type="button"
                    className={effectivePopulated ? "is-active" : undefined}
                    aria-pressed={effectivePopulated}
                    onClick={() => setResidentsMode("populated")}
                  >
                    With residents ({populatedCount})
                  </button>
                  <button
                    type="button"
                    className={!effectivePopulated ? "is-active" : undefined}
                    aria-pressed={!effectivePopulated}
                    onClick={() => setResidentsMode("empty")}
                  >
                    Empty map
                  </button>
                </div>
              </div>
            )}

            {active.city && effectivePopulated && cityOptions.length > 1 && (
              <label className="v34-inline-field">
                <span>Population preset</span>
                <select
                  className="v34-select"
                  value={activePreset?.id ?? ""}
                  onChange={(event) => setCityStartId(event.currentTarget.value)}
                >
                  {cityOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>{opt.name} ({opt.people})</option>
                  ))}
                </select>
              </label>
            )}

            {active.city && !effectivePopulated && areas.length > 0 && (
              <label className="v34-inline-field">
                <span>Area</span>
                <select
                  className="v34-select"
                  aria-label={"Where in " + active.city.name}
                  value={areaId}
                  onChange={(event) => setAreaId(event.currentTarget.value)}
                >
                  <option value="">Whole city, from the centre</option>
                  {areas.map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
                </select>
              </label>
            )}

            <div className="v34-inline-field">
              <span>Filter filmstrip</span>
              <span className="v34-input-box">
                <input
                  type="search"
                  aria-label="Search worlds"
                  placeholder="Search cities, scenes, teams…"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                />
                <Icon name="search" />
              </span>
              <div className="v34-filter-pills" role="group" aria-label="World categories">
                {([
                  ["all", "All"],
                  ["cities", "Real cities"],
                  ["scenes", "Scenes"],
                  ["orgs", "Teams & Orgs"],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={"v34-filter-pill" + (filter === id ? " is-active" : "")}
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="v34-opt-tile">
              <small>{clock ? "Start time" : "Start day"}</small>
              <strong>{startClockLine(clock)}</strong>
            </div>

            <div className="v34-popover-links">
              <Action action="starter" id="presets" label="Presets" className="v34-quiet-btn" />
              <Action action="starter" id="folder" label="Open folder" className="v34-quiet-btn" />
            </div>

            <button type="button" className="v34-primary-btn" data-start-scene-popover="" disabled={!canLaunch} onClick={() => launch()}>
              <span>{visibleStrip.length === 0 ? "No matching world" : !activeInVisible ? "Select a matching world" : `Start ${startBtnLabel}`}</span>
              {canLaunch && <Icon name="right" />}
            </button>
          </aside>
        )}
      </div>
    </form>
  );
}
