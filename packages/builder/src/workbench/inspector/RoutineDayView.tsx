// Day view for an agent's Routine calendar: Plan vs Actual live strip, Special events/incidents
// and a vertical 24-hour timeline with clickable place navigation and the live "now" marker.
import * as React from "react";
import type { IconName } from "@noopolis/ui";
import { Icon } from "@noopolis/ui/react";
import { formatClock } from "./routine-calendar.ts";
import type {
  RoutineBlock,
  RoutineBlockKind,
  RoutineDaySchedule,
  RoutineLiveComparison,
  RoutineLiveStatus,
  RoutineSpecialEvent,
  RoutineSpecialEventKind,
} from "./routine-calendar-types.ts";

export interface RoutineDayViewProps {
  day: RoutineDaySchedule;
  comparison: RoutineLiveComparison;
  currentMinute: number;
  editableTrips: boolean;
}

const KIND_LABELS: Readonly<Record<RoutineBlockKind, string>> = {
  sleep: "Sleep",
  commute: "Commute",
  work: "Work",
  meal: "Meal",
  visit: "Visit",
  home: "Home",
  event: "Event",
};

const EVENT_LABELS: Readonly<Record<RoutineSpecialEventKind, string>> = {
  meeting: "Meeting",
  delivery: "Delivery",
  appointment: "Appointment",
  law: "Law",
  world: "World",
  incident: "Incident",
};

function blockIcon(block: RoutineBlock): IconName {
  if (block.kind === "sleep") return "moon";
  if (block.kind === "home") return "home";
  if (block.kind === "meal") return "meal";
  if (block.kind === "work") return block.title === "School" ? "book" : "desk";
  if (block.kind === "visit") return "park";
  if (block.kind === "event") return "star";
  const mode = (block.mode ?? "").toLowerCase();
  if (mode === "bus") return "bus";
  if (mode === "train" || mode === "tram") return "train";
  if (mode === "car") return "car";
  return "footsteps";
}

function eventIcon(ev: RoutineSpecialEvent): IconName {
  if (ev.kind === "incident") return ev.incident === "gave-up" ? "x" : "alert";
  if (ev.kind === "law") return "document";
  if (ev.kind === "world") return "globe";
  if (ev.kind === "meeting") return "people";
  if (ev.kind === "delivery") return "car";
  return "calendar";
}

function statusIcon(status: RoutineLiveStatus): IconName {
  if (status === "on-plan") return "check";
  if (status === "in-transit") return "footsteps";
  if (status === "late") return "alert";
  if (status === "gave-up") return "x";
  if (status === "off-plan") return "compass";
  return "clock";
}

function formatSpan(startMinute: number, endMinute: number): string {
  const mins = Math.max(0, endMinute - startMinute);
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function planLabel(block: RoutineBlock): string {
  return `${block.title}${block.placeName ? ` · ${block.placeName}` : ""} (${formatClock(block.startMinute)}-${formatClock(block.endMinute)})`;
}

function blockMinHeight(block: RoutineBlock): number {
  const mins = Math.max(10, block.endMinute - block.startMinute);
  if (block.kind === "commute") return 50;
  if (block.kind === "sleep") return Math.min(72, Math.max(54, Math.round(mins * 0.14)));
  return Math.min(118, Math.max(58, Math.round(44 + mins * 0.16)));
}

function eventBadgeLabel(ev: RoutineSpecialEvent): string {
  if (ev.kind !== "incident") return EVENT_LABELS[ev.kind];
  if (ev.incident === "gave-up") return "Gave up";
  if (ev.incident === "rerouted") return "Rerouted";
  return "Late";
}

function PlaceButton({ placeName, placeTargetId, className = "routine-place-btn" }: {
  placeName: string; placeTargetId?: string | undefined; className?: string;
}): React.JSX.Element {
  if (!placeTargetId) {
    return <span className="routine-place-text t-clip" title={placeName}>{placeName}</span>;
  }
  return (
    <button
      type="button"
      className={className}
      data-action="focus"
      data-id={placeTargetId}
      aria-label={`Navigate to ${placeName}`}
    >
      <Icon name="compass" />
      <span className="t-clip" title={placeName}>{placeName}</span>
      <Icon name="right" />
    </button>
  );
}

/** Where the agent is against its plan right now; the Routine tab pins it above the day it scrolls. */
export function RoutineLiveCard({ comparison, currentMinute }: { comparison: RoutineLiveComparison; currentMinute: number }): React.JSX.Element {
  return (
    <section className="routine-live-card" data-status={comparison.status} aria-label="Live plan comparison">
      <div className="routine-live-head">
        <span className="routine-live-clock">
          <Icon name="clock" />
          <time>{formatClock(currentMinute)}</time>
        </span>
        <span className="routine-status-pill" data-status={comparison.status}>
          <Icon name={statusIcon(comparison.status)} />
          <span>{comparison.statusLabel}</span>
        </span>
      </div>
      <div className="routine-live-rows">
        <div className="routine-live-row">
          <span className="routine-live-key">Actual</span>
          <strong className="t-clip" title={comparison.actualLabel}>{comparison.actualLabel}</strong>
        </div>
        {comparison.plannedBlock && (
          <div className="routine-live-row">
            <span className="routine-live-key">Plan</span>
            <span className="t-clip" title={planLabel(comparison.plannedBlock)}>{planLabel(comparison.plannedBlock)}</span>
          </div>
        )}
      </div>
      {comparison.detail && <p className="routine-live-detail">{comparison.detail}</p>}
    </section>
  );
}

export function RoutineDayView({ day, comparison, currentMinute, editableTrips }: RoutineDayViewProps): React.JSX.Element {
  const specialList = [...day.incidents, ...day.events].sort((a, b) => (a.startMinute ?? 0) - (b.startMinute ?? 0));
  const nowIndex = day.isToday
    ? day.blocks.findIndex((b, idx) =>
      (currentMinute >= b.startMinute && currentMinute < b.endMinute) ||
      (idx === day.blocks.length - 1 && currentMinute >= b.startMinute))
    : -1;

  return (
    <div className="routine-day">

      {!day.isToday && day.simulated && day.historySummary && (
        <section className="routine-history-banner" aria-label="Simulated day summary">
          <Icon name={day.incidents.length ? "alert" : "check"} />
          <span>Simulated history: {day.historySummary}</span>
        </section>
      )}

      {specialList.length > 0 && (
        <section className="routine-events-section" aria-label="Special events and incidents">
          <h3 className="routine-subhead">
            <Icon name="star" />
            <span>Special events</span>
            <span className="routine-count">{specialList.length}</span>
          </h3>
          <ul className="routine-event-list" role="list">
            {specialList.map((ev) => (
              <li key={ev.id} className="routine-event-item" data-kind={ev.kind} data-incident={ev.incident}>
                <div className="routine-event-head">
                  <span className="routine-event-badge" data-kind={ev.kind} data-incident={ev.incident}>
                    <Icon name={eventIcon(ev)} />
                    <span>{eventBadgeLabel(ev)}</span>
                  </span>
                  {ev.startMinute !== undefined && <time className="routine-mono">{formatClock(ev.startMinute)}</time>}
                </div>
                <strong className="routine-event-title">{ev.title}</strong>
                {ev.detail && <p className="routine-event-detail">{ev.detail}</p>}
                {ev.placeName && <PlaceButton placeName={ev.placeName} placeTargetId={ev.placeTargetId} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="routine-timeline-section" aria-label="Daily timeline">
        <div className="routine-timeline-head">
          <h3 className="routine-subhead">
            <Icon name="calendar" />
            <span>Timeline</span>
          </h3>
          <span className="routine-pattern-tag" data-pattern={day.pattern}>
            {day.patternLabel}
            {day.workWindow ? ` · ${day.workWindow}` : ""}
          </span>
        </div>

        <ol className="routine-timeline" aria-label="Time blocks">
          {day.blocks.map((block, index) => {
            const isNow = index === nowIndex;
            const span = Math.max(1, block.endMinute - block.startMinute);
            const rawPct = isNow ? ((currentMinute - block.startMinute) / span) * 100 : 0;
            const nowTopPct = Math.max(0, Math.min(100, Math.round(rawPct)));
            const inlineEvents = specialList.filter(
              (ev) => ev.startMinute !== undefined && ev.startMinute >= block.startMinute && ev.startMinute < block.endMinute,
            );
            return (
              <li key={block.id} className="routine-slot" data-kind={block.kind} data-current={isNow ? "true" : undefined}>
                <div className="routine-rail" aria-hidden="true">
                  <span className="routine-rail-time">{formatClock(block.startMinute)}</span>
                  {/* The now line lives on the rail so it never covers the block's title or place button. */}
                  {isNow && <span className="routine-now-line" data-status={comparison.status} style={{ top: `${nowTopPct}%` }} />}
                </div>
                <div
                  className={"routine-block" + (isNow ? " is-now" : "")}
                  data-kind={block.kind}
                  style={{ minHeight: blockMinHeight(block) }}
                >
                  <div className="routine-block-top">
                    <span className="routine-kind-chip" data-kind={block.kind}>
                      <Icon name={blockIcon(block)} />
                      <span>{block.kind === "commute" && block.mode ? block.mode : block.kind === "work" && block.title === "School" ? "School" : KIND_LABELS[block.kind]}</span>
                    </span>
                    <span className="routine-block-meta">
                      {/* A trip leaves at its time and takes as long as the streets make it, so it shows no length. */}
                      <time className="routine-mono">
                        {block.kind === "commute" ? "Leaves " + formatClock(block.startMinute) : formatClock(block.startMinute) + "-" + formatClock(block.endMinute)}
                      </time>
                      {block.kind !== "commute" && <span className="routine-dur">{formatSpan(block.startMinute, block.endMinute)}</span>}
                      {editableTrips && block.tripId && (
                        <button
                          type="button"
                          className="routine-edit-btn"
                          data-action="edit-trip"
                          data-id={block.tripId}
                          aria-label={`Edit ${block.title}`}
                          title="Edit trip"
                        >
                          <Icon name="edit" />
                        </button>
                      )}
                    </span>
                  </div>

                  <div className="routine-block-body">
                    <strong className="routine-block-title">{block.title}</strong>
                    {block.placeName && <PlaceButton placeName={block.placeName} placeTargetId={block.placeTargetId} />}
                  </div>

                  {inlineEvents.length > 0 && (
                    <div className="routine-inline-marks">
                      {inlineEvents.map((ev) => (
                        <span key={ev.id} className="routine-inline-mark" data-kind={ev.kind} data-incident={ev.incident}>
                          <Icon name={eventIcon(ev)} />
                          <span className="t-clip" title={ev.title}>{ev.title}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  {isNow && (
                    <span className="routine-now-pill" data-status={comparison.status} aria-label={`Current time ${formatClock(currentMinute)}`}>
                      Now · {formatClock(currentMinute)}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
