// The Routine tab's calendar as the app draws it, for Kemal Yilmaz in the Berlin sample: the month with its bar and
// the selected day, built by the same model the tab builds from his trips and a short recorded session.
import * as React from "react";
import type { Person } from "@noopolis/model";
import { Panel, PanelBody, PanelHeader } from "@noopolis/ui/react";
import { berlinSociety } from "../src/simulation/cities/index.ts";
import {
  RoutineDayView, RoutineLegend, RoutineLiveCard, RoutineMonthBar, RoutineMonthView, buildRoutineCalendar, parseIsoDate,
  type RecordedSessionEvent, type RoutineSessionSnapshot,
} from "../src/workbench/inspector/index.ts";
import { Group, Item } from "./parts.tsx";

// Berlin's clock: the session opens at 05:29:45 and each tick is fifteen seconds.
const START_MINUTE = 329.75, MINUTES_PER_TICK = 0.25;
const tickAt = (dayIndex: number, minute: number): number => Math.round((dayIndex * 1440 + minute - START_MINUTE) / MINUTES_PER_TICK);

// Three days recorded the way the live session records them: Monday he reached the station eight minutes late,
// Tuesday he was rerouted on the way back from lunch and the S3 ran thin, Wednesday he is walking back from lunch.
function recordedSession(projectId: string, person: Person): RoutineSessionSnapshot {
  const at = (dayIndex: number, minute: number, kind: string, place: string): RecordedSessionEvent =>
    ({ tick: tickAt(dayIndex, minute), dayIndex, minute, kind, actor: person.id, target: place, payload: { place } });
  const now = { dayIndex: 2, minute: 803 };
  return {
    projectId, live: true, tick: tickAt(now.dayIndex, now.minute), startMinute: START_MINUTE, minutesPerTick: MINUTES_PER_TICK,
    currentMinute: now.minute, currentDayIndex: now.dayIndex,
    agent: { id: person.id, from: "brandenburger-tor", to: "hauptbahnhof", mode: "walk", progress: 0.6 },
    events: [
      at(0, 378, "presence.arrived", "hauptbahnhof"),
      { tick: tickAt(1, 455), dayIndex: 1, minute: 455, kind: "world.message", payload: { content: "S3 runs every 20 minutes after a signal fault" } },
      at(1, 754, "presence.rerouted", "brandenburger-tor"),
      at(2, 369, "presence.arrived", "hauptbahnhof"),
    ],
    laws: [],
    placeLabels: {},
  };
}

interface KemalSample { person: Person; model: ReturnType<typeof buildRoutineCalendar> }

function useKemal(): KemalSample | null {
  return React.useMemo(() => {
    const society = berlinSociety();
    const person = society.people.find((p) => p.id === "kemal-yilmaz");
    return person ? { person, model: buildRoutineCalendar(society, person, recordedSession(society.id, person)) } : null;
  }, []);
}

function Sample({ person, model }: KemalSample): React.JSX.Element {
  const [dayIndex, setDayIndex] = React.useState(model.currentDayIndex);
  const [cursor, setCursor] = React.useState(() => parseIsoDate(model.today.dateIso));
  const month = model.monthFor(cursor.year, cursor.month);
  const day = model.dayFor(dayIndex);
  const shiftMonth = (delta: number): void => {
    const next = new Date(Date.UTC(cursor.year, cursor.month - 1 + delta, 1));
    setCursor({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: 1 });
  };
  const header = <PanelHeader title={person.name} subtitle={person.role} icon="agent" />;
  return (
    <>
      <Item label="Month: bar and key pinned, the month scrolls">
        <Panel className="gallery-panel" aria-label="Routine month sample">
          {header}
          <PanelBody label="Routine" head={<div className="routine-head" data-view="month"><RoutineMonthBar label={month.label} onShiftMonth={shiftMonth} /><RoutineLegend /></div>}>
            <section className="routine-panel" data-view="month" aria-label="Routine calendar">
              <RoutineMonthView month={month} selectedDayIndex={dayIndex} onSelectDay={setDayIndex} onOpenDay={setDayIndex} />
            </section>
          </PanelBody>
        </Panel>
      </Item>
      <Item label="Day: live card pinned, the day scrolls">
        <Panel className="gallery-panel" aria-label="Routine day sample">
          {header}
          <PanelBody label="Routine" head={day.isToday ? <div className="routine-head" data-view="day"><RoutineLiveCard comparison={model.comparison} currentMinute={model.currentMinute} /></div> : undefined}>
            <section className="routine-panel" data-view="day" aria-label="Routine calendar">
              <RoutineDayView day={day} comparison={model.comparison} currentMinute={model.currentMinute} editableTrips={model.editableTrips} />
            </section>
          </PanelBody>
        </Panel>
      </Item>
    </>
  );
}

// An agent's Routine calendar: the month and the day it opens.
export function Calendar(): React.JSX.Element {
  const kemal = useKemal();
  return (
    <Group id="calendar" title="Routine calendar" stage intro="The Routine tab's month and day, built by the tab's own model for Kemal Yilmaz in Berlin from his daily trips and three recorded days: a late arrival, a detour and a thin S3.">
      {kemal ? <Sample {...kemal} /> : <Item label="Routine"><p className="gallery-intro">Kemal Yilmaz is missing from the Berlin sample.</p></Item>}
    </Group>
  );
}
