// Inline Start options panel rendered inside an expanded New simulation row: simulation name, city residents/empty
// toggle, population preset, city area, compiled start time, live summary, and Presets / Open folder links.
import * as React from "react";
import { Action, Icon } from "@noopolis/ui/react";
import type { NewSimItem } from "./new-simulation-items.ts";
import { sessionLine, startClockLine } from "./setup-start.ts";
import type { PresetOption } from "./start-choices.ts";

export interface NewSimulationOptionsProps {
  open: boolean;
  item: NewSimItem;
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
  clock: { stepSeconds: number; startMinute: number } | null;
  summaryText: string;
}

export function NewSimulationOptions({
  open,
  item,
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
  clock,
  summaryText,
}: NewSimulationOptionsProps): React.JSX.Element {
  const tabIndex = open ? 0 : -1;
  const fieldId = `ns-name-${item.choiceId}`;
  const presetId = `ns-preset-${item.choiceId}`;
  const areaFieldId = `ns-area-${item.choiceId}`;

  return (
    <div
      ref={(node) => {
        if (node) node.inert = !open;
      }}
      id="ns-options-panel"
      className={"ns-options-wrap" + (open ? " is-open" : "")}
      aria-hidden={!open}
    >
      <div className="ns-options-inner">
        <div className="ns-options-panel" role="region" aria-label="Start options">
          <div className="ns-opt-field">
            <label className="ns-opt-label" htmlFor={fieldId}>Simulation name</label>
            <input
              ref={open ? nameInputRef : undefined}
              id={fieldId}
              name="name"
              type="text"
              className="ns-opt-input"
              autoComplete="off"
              maxLength={120}
              tabIndex={tabIndex}
              placeholder={defaultTitle}
              value={customName}
              onChange={(event) => onCustomNameChange(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
          </div>

          {item.city && cityOptions.length > 0 && (
            <div className="ns-opt-field">
              <span className="ns-opt-label">Residents</span>
              <div className="ns-seg" role="group" aria-label="Residents">
                <button
                  type="button"
                  tabIndex={tabIndex}
                  className={"ns-seg-btn" + (effectivePopulated ? " is-active" : "")}
                  aria-pressed={effectivePopulated}
                  onClick={() => onResidentsModeChange("populated")}
                >
                  {effectivePopulated && <Icon name="check" />}
                  <span>With residents ({populatedCount})</span>
                </button>
                <button
                  type="button"
                  tabIndex={tabIndex}
                  className={"ns-seg-btn" + (!effectivePopulated ? " is-active" : "")}
                  aria-pressed={!effectivePopulated}
                  onClick={() => onResidentsModeChange("empty")}
                >
                  {!effectivePopulated && <Icon name="check" />}
                  <span>Empty map</span>
                </button>
              </div>
            </div>
          )}

          {item.city && effectivePopulated && cityOptions.length > 1 && (
            <div className="ns-opt-field">
              <label className="ns-opt-label" htmlFor={presetId}>Population preset</label>
              <select
                id={presetId}
                className="ns-opt-select"
                tabIndex={tabIndex}
                value={activePreset?.id ?? ""}
                onChange={(event) => onCityStartChange(event.currentTarget.value)}
              >
                {cityOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>{opt.name} ({opt.people})</option>
                ))}
              </select>
            </div>
          )}

          {item.city && !effectivePopulated && areas.length > 0 && (
            <div className="ns-opt-field">
              <label className="ns-opt-label" htmlFor={areaFieldId}>Area</label>
              <select
                id={areaFieldId}
                className="ns-opt-select"
                aria-label={"Where in " + item.city.name}
                tabIndex={tabIndex}
                value={areaId}
                onChange={(event) => onAreaChange(event.currentTarget.value)}
              >
                <option value="">Whole city, from the centre</option>
                {areas.map((each) => <option key={each.id} value={each.id}>{each.name}</option>)}
              </select>
            </div>
          )}

          <div className="ns-opt-field">
            <span className="ns-opt-label">{clock ? "Start time" : "Start day"}</span>
            <div className="ns-opt-clock">
              <strong>{startClockLine(clock)}</strong>
              <small>{sessionLine(clock)}</small>
            </div>
          </div>

          <div className="ns-opt-footer">
            <span className="ns-opt-summary">{summaryText}</span>
            <div className="ns-opt-links">
              <Action action="starter" id="presets" label="Browse all presets" icon="book" className="ns-link-btn" tabIndex={tabIndex} />
              <Action action="starter" id="folder" label="Open folder" icon="open" className="ns-link-btn" tabIndex={tabIndex} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
