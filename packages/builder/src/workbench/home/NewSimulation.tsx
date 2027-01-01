// New simulation vertical scrolling picker: quiet rows opening in place with interruptible CSS transitions,
// All / Ready / Cities / More filter tabs with keyboard arrow support, inline Options, and reduced motion.
import * as React from "react";
import { Action } from "@noopolis/ui/react";
import { startSimulation, type LibraryWorkspace } from "../../simulation/catalog/index.ts";
import { startAreas } from "../../worlds/contract/index.ts";
import type { ViewState } from "../shared/index.ts";
import {
  buildNewSimItems, formatKindCounts, groupNewSimSections, initialNewSimId, shortWorldTitle,
  type NewSimFilter, type NewSimItem,
} from "./new-simulation-items.ts";
import { NewSimulationOptions } from "./NewSimulationOptions.tsx";
import { NewSimulationRow } from "./NewSimulationRow.tsx";
import { startClockLine, useSessionClock, type CreateProject } from "./setup-start.ts";
import { cityStarts, defaultName, TEMPLATE } from "./start-choices.ts";

export interface NewSimulationProps {
  data: LibraryWorkspace;
  ui: ViewState;
  onCreate: CreateProject;
}

export function NewSimulation({ data, ui, onCreate }: NewSimulationProps): React.JSX.Element {
  const items = React.useMemo(() => buildNewSimItems(data), [data]);
  const earlyFilter = ui.earlyPicker?.filter;
  const [activeFilter, setActiveFilter] = React.useState<NewSimFilter>(
    earlyFilter === "ready" || earlyFilter === "cities" || earlyFilter === "more" ? earlyFilter : "all",
  );
  const [openId, setOpenId] = React.useState<string | null>(() => {
    const choice = ui.earlyPicker?.choice;
    if (choice === "") return null;
    return items.find((item) => item.choiceId === choice)?.id ?? initialNewSimId(items, ui.start);
  });
  const [optionsOpen, setOptionsOpen] = React.useState(ui.earlyPicker?.intent === "options");
  const [inputMode, setInputMode] = React.useState<"pointer" | "keyboard">("pointer");
  const [customName, setCustomName] = React.useState("");
  const [residentsMode, setResidentsMode] = React.useState<"populated" | "empty">("populated");
  const [cityStartId, setCityStartId] = React.useState("");
  const [areaId, setAreaId] = React.useState("");
  const rowRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const optionsBtnRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!ui.earlyPicker && (ui.start === "organization" || ui.start === "team" || ui.start === "organization-review" || ui.start === "team-review")) {
      const next = initialNewSimId(items, ui.start);
      setActiveFilter("all");
      setOpenId(next);
      setOptionsOpen(false);
      setCustomName("");
      setResidentsMode("populated");
      setCityStartId("");
      setAreaId("");
    }
  }, [ui.start, ui.earlyPicker, items]);

  const active = items.find((item) => item.id === openId) ?? items[0]!;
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

  const defaultTitle = active.id === "" || active.id.startsWith("empty-")
    ? active.name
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
    ? shortWorldTitle(effectivePopulated && activePreset ? activePreset.name : activeArea?.name ?? active.city.name)
    : active.shortName;

  const launchName = customName.trim() || defaultTitle;
  const startBtnLabel = customName.trim() || activeShortLabel;
  const kindCounts = formatKindCounts(active.kind, design);
  const population = kindCounts.shortCount;
  const whoText = kindCounts.whoText;
  const populatedCount = active.city
    ? ((activePreset ?? cityOptions[0])?.people ?? design.people.length)
    : active.design.people.length;

  const filters: readonly { id: NewSimFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: items.length },
    { id: "ready", label: "Ready", count: items.filter((i) => i.section === "ready").length },
    { id: "cities", label: "Cities", count: items.filter((i) => i.section === "cities").length },
    { id: "more", label: "More", count: items.filter((i) => i.section === "more").length },
  ];

  const sections = React.useMemo(() => groupNewSimSections(items, activeFilter), [items, activeFilter]);
  const flatItems = React.useMemo(() => sections.flatMap((sec) => sec.items), [sections]);

  function resetSelectionFor(item: NewSimItem): void {
    setCustomName("");
    setResidentsMode(item.preset || item.templateId ? "populated" : "empty");
    setCityStartId(item.city ? (cityStarts(item.city)[0]?.id ?? "") : "");
    setAreaId("");
  }

  function selectFilter(filterId: NewSimFilter, mode: "pointer" | "keyboard"): void {
    setInputMode(mode);
    setActiveFilter(filterId);
    const nextFlat = groupNewSimSections(items, filterId).flatMap((sec) => sec.items);
    if (!nextFlat.some((item) => item.id === openId)) {
      const next = nextFlat[0] ?? null;
      setOpenId(next ? next.id : null);
      setOptionsOpen(false);
      if (next) resetSelectionFor(next);
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number): void {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? filters.length - 1
        : event.key === "ArrowRight"
          ? (index + 1) % filters.length
          : (index - 1 + filters.length) % filters.length;
    const next = filters[nextIndex];
    if (next) {
      selectFilter(next.id, "keyboard");
      tabRefs.current[next.id]?.focus();
    }
  }

  function handleToggleRow(item: NewSimItem): void {
    setInputMode("pointer");
    if (openId === item.id) {
      setOpenId(null);
      setOptionsOpen(false);
    } else {
      setOpenId(item.id);
      setOptionsOpen(false);
      resetSelectionFor(item);
    }
  }

  function handleRowKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number, item: NewSimItem): void {
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setInputMode("keyboard");
      const nextIndex = event.key === "Home"
        ? 0
        : event.key === "End"
          ? flatItems.length - 1
          : event.key === "ArrowDown"
            ? Math.min(flatItems.length - 1, index + 1)
            : Math.max(0, index - 1);
      const target = flatItems[nextIndex];
      if (target) {
        setOpenId(target.id);
        setOptionsOpen(false);
        resetSelectionFor(target);
        const btn = rowRefs.current[target.choiceId];
        btn?.focus();
        btn?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setInputMode("keyboard");
      if (optionsOpen) {
        setOptionsOpen(false);
        optionsBtnRef.current?.focus({ preventScroll: true });
      } else if (openId === item.id) {
        setOpenId(null);
      }
    }
  }

  React.useEffect(() => {
    if (!optionsOpen && openId === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      if (document.querySelector("#dialog[open], .search-modal-backdrop")) return;
      event.preventDefault();
      event.stopPropagation();
      setInputMode("keyboard");
      if (optionsOpen) {
        setOptionsOpen(false);
        optionsBtnRef.current?.focus({ preventScroll: true });
      } else {
        setOpenId(null);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [optionsOpen, openId]);

  function launchFor(item: NewSimItem): void {
    if (openId !== item.id) return;
    if (activePreset) {
      const tpl = activePreset.id.startsWith(TEMPLATE) ? activePreset.id.slice(TEMPLATE.length) : activePreset.id;
      onCreate(launchName, active.kind, "", tpl);
    } else if (active.templateId && effectivePopulated) {
      onCreate(launchName, active.kind, "", active.templateId);
    } else {
      onCreate(launchName, active.kind, active.worldId, undefined, areaId || undefined);
    }
  }

  const summaryLine = `${shortWorldTitle(customName.trim() || activeDisplayTitle)} · ${population} · ${startClockLine(clock)}`;
  let runningIndex = -1;

  return (
    <form
      id="blank-project"
      className="ns-root"
      data-kind={active.kind}
      data-scene={active.choiceId}
      data-input-mode={inputMode}
      onPointerDown={() => {
        if (inputMode !== "pointer") setInputMode("pointer");
      }}
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="ns-wrap">
        <header className="ns-head">
          <div className="ns-head-copy">
            <h1 id={openId === null ? "starter-title" : undefined} className="ns-title" tabIndex={openId === null ? -1 : undefined}>
              Start a simulation
            </h1>
            <p className="ns-subtitle">
              Open any row to check residents, setting, and start options.
            </p>
          </div>
          <div className="ns-filter-bar" role="tablist" aria-label="Filter worlds">
            {filters.map((f, idx) => {
              const isSelected = activeFilter === f.id;
              return (
                <button
                  key={f.id}
                  ref={(node) => {
                    tabRefs.current[f.id] = node;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  className={"ns-filter-btn" + (isSelected ? " is-active" : "")}
                  onClick={() => selectFilter(f.id, "pointer")}
                  onKeyDown={(event) => handleTabKeyDown(event, idx)}
                >
                  <span>{f.label}</span>
                  <span className="ns-filter-count">{f.count}</span>
                </button>
              );
            })}
          </div>
        </header>

        <div className="ns-sections">
          {sections.map((section) => (
            <section key={section.id} className="ns-section" aria-labelledby={`ns-sec-${section.id}`}>
              <div className="ns-section-head">
                <h2 id={`ns-sec-${section.id}`}>{section.title}</h2>
                <span>{section.note}</span>
              </div>

              <div className="ns-list" role="list">
                {section.items.map((item) => {
                  runningIndex += 1;
                  const itemIndex = runningIndex;
                  const isOpen = openId === item.id;
                  const rowTitle = isOpen ? (customName.trim() || activeDisplayTitle) : item.name;
                  const rowCount = isOpen ? population : item.countLabel;

                  return (
                    <NewSimulationRow
                      key={item.choiceId}
                      item={item}
                      isOpen={isOpen}
                      optionsOpen={optionsOpen}
                      rowTitle={rowTitle}
                      rowCount={rowCount}
                      whoText={whoText}
                      startBtnLabel={startBtnLabel}
                      clock={clock}
                      triggerRef={(node) => {
                        rowRefs.current[item.choiceId] = node;
                      }}
                      optionsBtnRef={optionsBtnRef}
                      onToggle={() => handleToggleRow(item)}
                      onKeyDown={(event) => handleRowKeyDown(event, itemIndex, item)}
                      onLaunch={() => launchFor(item)}
                      onToggleOptions={() => {
                        setInputMode("pointer");
                        setOptionsOpen((was) => !was);
                      }}
                      optionsPanel={isOpen ? (
                        <NewSimulationOptions
                          open={optionsOpen}
                          item={item}
                          defaultTitle={defaultTitle}
                          customName={customName}
                          onCustomNameChange={setCustomName}
                          nameInputRef={nameInputRef}
                          cityOptions={cityOptions}
                          effectivePopulated={effectivePopulated}
                          populatedCount={populatedCount}
                          onResidentsModeChange={setResidentsMode}
                          activePreset={activePreset}
                          onCityStartChange={setCityStartId}
                          areas={areas}
                          areaId={areaId}
                          onAreaChange={setAreaId}
                          clock={clock}
                          summaryText={summaryLine}
                        />
                      ) : undefined}
                    />
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <footer className="ns-footer">
          <Action action="starter" id="presets" label="Browse all presets" icon="book" className="ns-footer-btn" />
          <Action action="starter" id="folder" label="Open folder" icon="open" className="ns-footer-btn" />
        </footer>
      </div>
    </form>
  );
}
