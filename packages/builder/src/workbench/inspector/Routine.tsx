// An agent's Routine tab (Day timeline + Month calendar + Special events + Crowd goals) and the trip form.
import * as React from "react";
import { TRAVEL_MODES, uid, validTrip, type Person, type Society, type Trip } from "@noopolis/model";
import { Action, Card, Chip, Empty, Field, Icon, LinkButton, Note, PanelBody, Row, Section, SegmentedTabs, type TabOption } from "@noopolis/ui/react";
import { confirmChange, modal, textValue } from "../shared/index.ts";
import { subscribeAgentPov } from "./agent-pov.ts";
import { buildRoutineCalendar, parseIsoDate } from "./routine-calendar.ts";
import { getRoutineSessionSnapshot } from "./routine-session.ts";
import { RoutineDayView, RoutineLiveCard } from "./RoutineDayView.tsx";
import { RoutineLegend, RoutineMonthBar, RoutineMonthView } from "./RoutineMonthView.tsx";
import type { RoutineWeekday } from "./routine-calendar-types.ts";

type CalendarView = "day" | "month";

const VIEW_TABS: readonly TabOption[] = [
  { value: "day", label: "Day" },
  { value: "month", label: "Month" },
];

const WEEKDAY_SHORT: Readonly<Record<RoutineWeekday, string>> = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function formatShortDate(iso: string, weekday: RoutineWeekday): string {
  const { month, day } = parseIsoDate(iso);
  return `${WEEKDAY_SHORT[weekday]}, ${MONTH_SHORT[month - 1] ?? ""} ${day}`;
}

export function Routine({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const [, setVersion] = React.useState(0);
  React.useEffect(() => subscribeAgentPov(() => setVersion((n) => n + 1)), []);

  const session = getRoutineSessionSnapshot(society, person);
  const model = buildRoutineCalendar(society, person, session);

  const [view, setView] = React.useState<CalendarView>("day");
  const [dayOffset, setDayOffset] = React.useState<number | null>(null);
  const [monthCursor, setMonthCursor] = React.useState<{ year: number; month: number } | null>(null);

  React.useEffect(() => {
    setDayOffset(null);
    setMonthCursor(null);
  }, [person.id, society.id]);

  const activeDayIndex = dayOffset ?? model.currentDayIndex;
  const activeDay = model.dayFor(activeDayIndex);
  const defaultMonth = parseIsoDate(activeDay.dateIso);
  const shownYear = monthCursor?.year ?? defaultMonth.year;
  const shownMonth = monthCursor?.month ?? defaultMonth.month;
  const monthData = view === "month" ? model.monthFor(shownYear, shownMonth) : null;

  function shiftMonth(delta: number): void {
    const next = new Date(Date.UTC(shownYear, shownMonth - 1 + delta, 1));
    setMonthCursor({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1 });
  }

  function handleSelectMonthDay(dayIndex: number): void {
    setDayOffset(dayIndex);
    const parsed = parseIsoDate(model.dayFor(dayIndex).dateIso);
    setMonthCursor({ year: parsed.year, month: parsed.month });
  }

  function handleOpenDay(dayIndex: number): void {
    setDayOffset(dayIndex);
    setView("day");
  }

  const addTrip = <Action action="new-trip" label="Add daily trip" icon="plus" className="button outline routine-add-btn" id={person.id} canvas />;

  if (model.mode === "goals-only") {
    return (
      <PanelBody label="Routine" foot={model.editableTrips ? addTrip : undefined}>
      <Section title={model.personKind === "crowd" ? "Crowd member goals" : "Goals"} label="Agent goals"
        action={model.originLabel ? <Chip tone="brand">{model.originLabel}</Chip> : undefined}>
        <Note>
          {model.personKind === "crowd"
            ? "This crowd member has no routine schedule yet. Active goals are shown below."
            : "No daily trips or routine activities yet. Active goals are shown below."}
        </Note>
        {model.goals.length > 0 ? (
          <Card>
            {model.goals.map((goal) => {
              const when = [goal.timeLabel, goal.daysLabel].filter(Boolean).join(" · ");
              const place = goal.placeName && goal.placeTargetId;
              return (
                <Row key={goal.id} label={goal.title} hint={place ? undefined : goal.detail || undefined}>
                  <span className="insp-chips">
                    {when && <span>{when}</span>}
                    {place && (
                      <LinkButton icon="compass" data-action="focus" data-id={goal.placeTargetId} aria-label={`Navigate to ${goal.placeName}`}>
                        <span className="t-clip" title={goal.placeName}>{goal.placeName}</span>
                      </LinkButton>
                    )}
                  </span>
                </Row>
              );
            })}
          </Card>
        ) : (
          <Empty icon="target">No goals recorded.</Empty>
        )}
      </Section>
      </PanelBody>
    );
  }

  const head = (
    <div className="routine-head" data-view={view}>
      <div className="routine-top">
        <SegmentedTabs
          value={view}
          onChange={(next) => setView(next === "month" ? "month" : "day")}
          options={VIEW_TABS}
          label="Routine view"
          className="routine-view-tabs"
        />
        {model.originLabel && <Chip tone="brand">{model.originLabel}</Chip>}
      </div>
      {view === "day" ? (
        <div className="routine-day-nav">
          <button type="button" className="icon-btn routine-nav-btn" aria-label="Previous day" onClick={() => setDayOffset(activeDayIndex - 1)}>
            <Icon name="left" />
          </button>
          <div className="routine-day-heading">
            <strong>{formatShortDate(activeDay.dateIso, activeDay.weekday)}</strong>
            <small>
              {activeDay.isToday ? "Today" : activeDay.dayIndex >= 0 ? `Day ${activeDay.dayIndex + 1}` : activeDay.dateIso}
              {" · "}
              {activeDay.patternLabel}
            </small>
          </div>
          {!activeDay.isToday && (
            <button type="button" className="button quiet routine-today-btn" onClick={() => setDayOffset(null)}>Today</button>
          )}
          <button type="button" className="icon-btn routine-nav-btn" aria-label="Next day" onClick={() => setDayOffset(activeDayIndex + 1)}>
            <Icon name="right" />
          </button>
        </div>
      ) : monthData && <RoutineMonthBar label={monthData.label} onShiftMonth={shiftMonth} />}
      {view === "day" && activeDay.isToday && <RoutineLiveCard comparison={model.comparison} currentMinute={model.currentMinute} />}
      {view === "month" && monthData && <RoutineLegend />}
    </div>
  );

  return (
    <PanelBody label="Routine" head={head} foot={model.editableTrips ? addTrip : undefined}>
      <section className="routine-panel" data-view={view} aria-label="Routine calendar">
        {view === "day" && (
          <RoutineDayView day={activeDay} comparison={model.comparison} currentMinute={model.currentMinute} editableTrips={model.editableTrips} />
        )}
        {view === "month" && monthData && (
          <RoutineMonthView month={monthData} selectedDayIndex={activeDayIndex} onSelectDay={handleSelectMonthDay} onOpenDay={handleOpenDay} />
        )}
      </section>
    </PanelBody>
  );
}
export function tripForm(p: Person, trip: Trip | null | undefined, persist: () => void): void {
  const modes = [...new Set([...TRAVEL_MODES, trip?.mode].filter((m): m is string => !!m))];
  const plain = { maxLength: null };
  modal(
    trip ? "Edit daily trip" : "New daily trip",
    <>
      <Field title="From" name="from" value={trip?.from || ""} required maxLength={120} />
      <Field title="To" name="to" value={trip?.to || ""} required maxLength={120} />
      <div className="trip-fields">
        <Field title="Departure" name="departure" value={trip?.departure || "18:00"} type="time" required {...plain} />
        <Field title="Travel minutes" name="minutes" value={trip?.minutes ?? 120} type="number" min="1" max="1440" required {...plain} />
      </div>
      <label className="field">
        <span>Transport</span>
        <select name="mode" aria-label="Transport" defaultValue={trip?.mode || "Walk"}>
          {modes.map((m) => <option key={m}>{m}</option>)}
        </select>
      </label>
      <Field title="Travel group (optional)" name="party" value={trip?.party || ""} placeholder="Shared name for people leaving together" {...plain} />
      <Field title="Media along the way, separated by commas" name="channels" value={(trip?.channels || []).join(", ")}
        placeholder="Public notices, word of mouth" {...plain} />
    </>,
    trip ? "Save trip" : "Add trip",
    (f) => {
      const party = textValue(f, "party");
      const entry: Trip = {
        id: trip?.id || uid("trip"),
        from: textValue(f, "from"),
        to: textValue(f, "to"),
        departure: textValue(f, "departure"),
        minutes: Number(textValue(f, "minutes")),
        mode: textValue(f, "mode"),
        ...(party ? { party } : {}),
        channels: [...new Set(textValue(f, "channels").split(",").map((v) => v.trim()).filter(Boolean))],
      };
      if (!validTrip(entry)) throw new Error("Enter locations, a departure time and a duration between 1 and 1440 minutes.");
      p.trips = trip ? (p.trips || []).map((t) => (t.id === trip.id ? entry : t)) : [...(p.trips || []), entry];
      persist();
    },
    trip
      ? () => confirmChange("Remove daily trip?", "This journey will be removed from the character's routine.", "Remove trip", () => {
        p.trips = (p.trips || []).filter((t) => t.id !== trip.id);
        persist();
      })
      : null,
  );
}
