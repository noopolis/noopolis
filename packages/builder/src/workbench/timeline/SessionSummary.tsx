// The V33 Session settings summary: the run's clock, length, season and decisions at a glance, above the fields
// that change them.
import * as React from "react";
import { Icon } from "@noopolis/ui/react";
import type { IconName } from "@noopolis/ui";
import { timeText } from "../shared/index.ts";

export interface SessionSummaryProps {
  /** Minutes after midnight the session starts at. */
  startMinute: number;
  /** World minutes per step. */
  step: number;
  /** Whole days the session runs, or null when it runs until paused. */
  days: number | null;
  /** The weather in words, such as "Amsterdam climate · 16 April" or "Off". */
  season: string;
  decisions: string;
}

// The designed start, read as the dock reads the clock at tick 0: whole minutes, never rounded up, so 02:29:45
// shows 02:29 in both.
const clock = (minute: number): string => timeText(((minute % 1440) + 1440) % 1440);

const stepText = (minutes: number): string =>
  minutes >= 1 ? `${Math.round(minutes * 10) / 10} min per step` : `${Math.round(minutes * 60)} s per step`;

export function SessionSummary({ startMinute, step, days, season, decisions }: SessionSummaryProps): React.JSX.Element {
  const tiles: [IconName, string, string, string][] = [
    ["clock", "Start", clock(startMinute), "Day 1 · " + stepText(step)],
    ["calendar", "Length", days ? `${days} ${days === 1 ? "day" : "days"}` : "Open-ended", days ? "Then the run stops" : "Runs until paused"],
    ["cloud", "Season and weather", season, "Applies from the start"],
    ["nodes", "Agent decisions", decisions, "How people choose"],
  ];
  return (
    <dl className="v33-session-summary" aria-label="This run">
      {tiles.map(([icon, label, value, detail]) => (
        <div key={label} className="v33-session-tile">
          <dt><i aria-hidden="true"><Icon name={icon} /></i>{label}</dt>
          <dd><b>{value}</b><small>{detail}</small></dd>
        </div>
      ))}
    </dl>
  );
}
