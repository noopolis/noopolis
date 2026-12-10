// Month view for an agent's Routine calendar: Monday-first month grid showing weekday/weekend/off patterns,
// special events by day, simulated history and a selected-day detail card.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import { formatClock } from "./routine-calendar.ts";
import type { RoutineMonthDay, RoutineMonthView as MonthViewData } from "./routine-calendar-types.ts";

export interface RoutineMonthViewProps {
  month: MonthViewData;
  selectedDayIndex: number;
  onSelectDay(dayIndex: number): void;
  onOpenDay(dayIndex: number): void;
}

// The month's title between previous and next, pinned above the grid in the Routine tab's head.
export function RoutineMonthBar({ label, onShiftMonth }: { label: string; onShiftMonth(delta: number): void }): React.JSX.Element {
  return (
    <div className="routine-month-bar">
      <button type="button" className="icon-btn routine-nav-btn" aria-label="Previous month" onClick={() => onShiftMonth(-1)}>
        <Icon name="left" />
      </button>
      <h3 className="routine-month-title">{label}</h3>
      <button type="button" className="icon-btn routine-nav-btn" aria-label="Next month" onClick={() => onShiftMonth(1)}>
        <Icon name="right" />
      </button>
    </div>
  );
}

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function dayAriaLabel(day: RoutineMonthDay): string {
  const parts = [`${day.dateIso}`, day.patternLabel];
  if (day.isToday) parts.push("Today");
  if (day.simulated) parts.push("Simulated");
  if (day.events.length) parts.push(`${day.events.length} ${day.events.length === 1 ? "event" : "events"}`);
  if (day.incidents.length) parts.push(`${day.incidents.length} ${day.incidents.length === 1 ? "incident" : "incidents"}`);
  return parts.join(", ");
}

/** The month's key; the Routine tab pins it above the month it scrolls. */
export function RoutineLegend(): React.JSX.Element {
  return (
    <div className="routine-legend" aria-label="Calendar key">
      <span className="routine-legend-item" data-pattern="weekday"><i aria-hidden="true">W</i> Weekday</span>
      <span className="routine-legend-item" data-pattern="weekend"><i aria-hidden="true">O</i> Weekend / Off</span>
      <span className="routine-legend-item" data-cue="event"><i aria-hidden="true">◆</i> Event</span>
      <span className="routine-legend-item" data-cue="incident"><i aria-hidden="true">!</i> Incident</span>
      <span className="routine-legend-item" data-cue="history"><i aria-hidden="true">✓</i> Simulated</span>
    </div>
  );
}

export function RoutineMonthView({
  month,
  selectedDayIndex,
  onSelectDay,
  onOpenDay,
}: RoutineMonthViewProps): React.JSX.Element {
  const gridRef = React.useRef<HTMLDivElement>(null);
  const selectedDay = month.days.find((d) => d.dayIndex === selectedDayIndex) ?? month.days.find((d) => d.isToday) ?? month.days.find((d) => d.inMonth) ?? month.days[0];
  const weeks: RoutineMonthDay[][] = [];
  for (let i = 0; i < month.days.length; i += 7) weeks.push(month.days.slice(i, i + 7));

  function handleCellKey(event: React.KeyboardEvent<HTMLButtonElement>, day: RoutineMonthDay): void {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "ArrowDown" ? 7 : event.key === "ArrowUp" ? -7 : 0;
    if (!step) return;
    event.preventDefault();
    const target = day.dayIndex + step;
    onSelectDay(target);
    const nextBtn = gridRef.current?.querySelector<HTMLButtonElement>(`button[data-day-index="${target}"]`);
    nextBtn?.focus();
  }

  return (
    <div className="routine-month">

      <div ref={gridRef} className="routine-grid" role="grid" aria-label={month.label}>
        <div className="routine-grid-row routine-grid-head" role="row">
          {WEEKDAY_HEADERS.map((label) => (
            <div key={label} className="routine-grid-weekday" role="columnheader">{label}</div>
          ))}
        </div>

        {weeks.map((week, wi) => (
          <div key={wi} className="routine-grid-row" role="row">
            {week.map((day) => {
              const isSelected = selectedDay?.dayIndex === day.dayIndex;
              const hasEvent = day.events.length > 0;
              const hasIncident = day.incidents.length > 0;
              return (
                <div key={day.dateIso} className="routine-grid-cell" role="gridcell">
                  <button
                    type="button"
                    className={
                      "routine-day-btn" +
                      (!day.inMonth ? " is-outside" : "") +
                      (day.isToday ? " is-today" : "") +
                      (isSelected ? " is-selected" : "") +
                      (day.simulated ? " is-simulated" : "")
                    }
                    data-day-index={day.dayIndex}
                    data-date={day.dateIso}
                    data-pattern={day.pattern}
                    aria-pressed={isSelected}
                    aria-current={day.isToday ? "date" : undefined}
                    aria-label={dayAriaLabel(day)}
                    onClick={() => onSelectDay(day.dayIndex)}
                    onKeyDown={(e) => handleCellKey(e, day)}
                  >
                    <span className="routine-day-num">{day.dayOfMonth}</span>
                    <span className="routine-day-code" data-pattern={day.pattern} aria-hidden="true">{day.routineCode}</span>
                    <span className="routine-day-cues" aria-hidden="true">
                      {day.simulated && !hasIncident && <span className="routine-cue routine-cue-ok">✓</span>}
                      {hasIncident && <span className="routine-cue routine-cue-inc">!</span>}
                      {hasEvent && <span className="routine-cue routine-cue-ev">◆</span>}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {selectedDay && (
        <section className="routine-day-detail" aria-label="Selected day details">
          <div className="routine-detail-head">
            <div>
              <strong>{selectedDay.dateIso}</strong>
              <span className="routine-pattern-tag" data-pattern={selectedDay.pattern}>
                {selectedDay.patternLabel}
                {selectedDay.workWindow ? ` · ${selectedDay.workWindow}` : ""}
              </span>
            </div>
            <button type="button" className="button quiet routine-open-day" onClick={() => onOpenDay(selectedDay.dayIndex)}>
              Open day
            </button>
          </div>

          {selectedDay.simulated && (
            <p className="routine-detail-history">
              <Icon name={selectedDay.incidents.length ? "alert" : "check"} />
              <span>{selectedDay.historySummary || (selectedDay.isToday ? "Simulating now" : "Simulated on schedule")}</span>
            </p>
          )}

          {selectedDay.incidents.length > 0 || selectedDay.events.length > 0 ? (
            <ul className="routine-detail-events" role="list">
              {[...selectedDay.incidents, ...selectedDay.events].map((ev) => (
                <li key={ev.id} data-kind={ev.kind} data-incident={ev.incident}>
                  <span className="routine-mono">{ev.startMinute !== undefined ? formatClock(ev.startMinute) : "All day"}</span>
                  <span className="t-clip" title={ev.title}>{ev.title}</span>
                  {ev.placeName && ev.placeTargetId && (
                    <button
                      type="button"
                      className="routine-mini-place"
                      data-action="focus"
                      data-id={ev.placeTargetId}
                      aria-label={`Navigate to ${ev.placeName}`}
                    >
                      {ev.placeName}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="routine-detail-empty">No special events or incidents on this day.</p>
          )}
        </section>
      )}
    </div>
  );
}
