// Start options popover for the V34 Scene starter: rename, residents/empty toggle, city preset/area selectors,
// filmstrip filter, start time tile, Presets/Open folder links, and explicit Start button.
import * as React from "react";
import { Action, Icon } from "@noopolis/ui/react";
import type { SceneItem } from "./scene-items.ts";
import { startClockLine } from "./setup-start.ts";
import type { PresetOption } from "./start-choices.ts";

export type KindFilter = "all" | "cities" | "scenes" | "orgs";

export interface SceneOptionsPopoverProps {
  active: SceneItem;
  defaultTitle: string;
  customName: string;
  onCustomNameChange(next: string): void;
  nameInputRef: React.RefObject<HTMLInputElement>;
  cityOptions: readonly PresetOption[];
  effectivePopulated: boolean;
  populatedCount: number;
  onResidentsModeChange(mode: "populated" | "empty"): void;
  activePreset: PresetOption | undefined;
  onCityStartChange(id: string): void;
  areas: readonly { id: string; name: string }[];
  areaId: string;
  onAreaChange(id: string): void;
  query: string;
  onQueryChange(next: string): void;
  filter: KindFilter;
  onFilterChange(next: KindFilter): void;
  clock: { stepSeconds: number; startMinute: number } | null;
  canLaunch: boolean;
  launchLabel: string;
  onLaunch(): void;
  onClose(): void;
}

const FILTER_PILLS: readonly [KindFilter, string][] = [
  ["all", "All"],
  ["cities", "Real cities"],
  ["scenes", "Scenes"],
  ["orgs", "Teams & Orgs"],
];

export function SceneOptionsPopover({
  active,
  defaultTitle,
  customName,
  onCustomNameChange,
  nameInputRef,
  cityOptions,
  effectivePopulated,
  populatedCount,
  onResidentsModeChange,
  activePreset,
  onCityStartChange,
  areas,
  areaId,
  onAreaChange,
  query,
  onQueryChange,
  filter,
  onFilterChange,
  clock,
  canLaunch,
  launchLabel,
  onLaunch,
  onClose,
}: SceneOptionsPopoverProps): React.JSX.Element {
  return (
    <aside id="v34-options-popover" className="v34-popover pos-stage" role="dialog" aria-label="Start options">
      <div className="v34-popover-head">
        <strong>Start options</strong>
        <button type="button" className="v34-close-btn" aria-label="Close options" onClick={onClose}>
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
            onChange={(event) => onCustomNameChange(event.currentTarget.value)}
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
              onClick={() => onResidentsModeChange("populated")}
            >
              With residents ({populatedCount})
            </button>
            <button
              type="button"
              className={!effectivePopulated ? "is-active" : undefined}
              aria-pressed={!effectivePopulated}
              onClick={() => onResidentsModeChange("empty")}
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
            onChange={(event) => onCityStartChange(event.currentTarget.value)}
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
            onChange={(event) => onAreaChange(event.currentTarget.value)}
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
            onChange={(event) => onQueryChange(event.currentTarget.value)}
            onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
          />
          <Icon name="search" />
        </span>
        <div className="v34-filter-pills" role="group" aria-label="World categories">
          {FILTER_PILLS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={"v34-filter-pill" + (filter === id ? " is-active" : "")}
              aria-pressed={filter === id}
              onClick={() => onFilterChange(id)}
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

      <button type="button" className="v34-primary-btn" data-start-scene-popover="" disabled={!canLaunch} onClick={onLaunch}>
        <span>{launchLabel}</span>
        {canLaunch && <Icon name="right" />}
      </button>
    </aside>
  );
}
