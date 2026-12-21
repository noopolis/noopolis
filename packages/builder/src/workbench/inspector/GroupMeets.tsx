// A group's weekly meeting, in its "How they work" tab: where, on which days, from when and for how long. Every
// member's day keeps it in the running city (group-meetings.ts in the model). A group whose own words already say when
// it meets is offered that meeting in one click.
import * as React from "react";
import { meetingInWords, meetingPlaces, meetingWhen, populationWeekdays, weekdayName, type GroupMeeting, type PopulationWeekday, type Society, type Team } from "@noopolis/model";
import { Card, Note, Row, Section } from "@noopolis/ui/react";
import { editGroup } from "./GroupOverview.tsx";

const LENGTHS = [30, 45, 60, 90, 120, 180] as const;
const lengthText = (minutes: number): string => (minutes < 60 ? minutes + " min" : minutes % 60 ? Math.floor(minutes / 60) + " h " + (minutes % 60) + " min" : minutes / 60 + " h");

function setMeets(team: Team, meets: GroupMeeting | null, note: string): void {
  editGroup(team.id, (group) => {
    if (meets) group.meets = meets;
    else delete group.meets;
    return note;
  });
}

function Days({ team, meets }: { team: Team; meets: GroupMeeting }): React.JSX.Element {
  const toggle = (day: PopulationWeekday): void => {
    const days = meets.days.includes(day) ? meets.days.filter((d) => d !== day) : populationWeekdays.filter((d) => d === day || meets.days.includes(d));
    if (days.length) setMeets(team, { ...meets, days }, "");
  };
  return <div className="week-days" role="group" aria-label="Meets on">
    {populationWeekdays.map((day) => <button key={day} type="button" className="chip" aria-pressed={meets.days.includes(day)} aria-label={weekdayName(day)}
      onClick={() => toggle(day)}>{weekdayName(day).slice(0, 3)}</button>)}
  </div>;
}

export function GroupMeets({ s, team }: { s: Society; team: Team }): React.JSX.Element {
  const places = meetingPlaces(s, team);
  const meets = team.meets;
  const placeName = (id: string): string => places.find(([key]) => key === id)?.[1] ?? id;
  if (!meets) {
    const said = meetingInWords(team.dynamics ?? "", places);
    const start: GroupMeeting | undefined = said ?? (places[0] && { place: places[0][0], days: ["sat"], time: "10:00", minutes: 60 });
    return <Section title="Meets" label="Weekly meeting">
      <Card>
        <Note>{said ? "Your words say they meet at " + placeName(said.place) + " " + meetingWhen(said, weekdayName) + ". Members go only once it is a weekly meeting."
          : places.length ? "No regular meeting. Members go once you add one." : "Add a place first: a group meets at a place."}</Note>
        {start && <button type="button" className="button" onClick={() => setMeets(team, start, team.name + " meets at " + placeName(start.place) + " " + meetingWhen(start, weekdayName) + ".")}>
          {said ? "Make it a weekly meeting" : "Add a weekly meeting"}</button>}
      </Card>
    </Section>;
  }
  const change = (patch: Partial<GroupMeeting>): void => setMeets(team, { ...meets, ...patch }, "");
  return <Section title="Meets" label="Weekly meeting">
    <Card>
      <Row label="Where" htmlFor="meets-place">
        <select id="meets-place" className="ds-inline" value={meets.place} onChange={(event) => change({ place: event.target.value })}>
          {!places.some(([id]) => id === meets.place) && <option value={meets.place}>{placeName(meets.place)}</option>}
          {places.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </Row>
      <Row label="Days"><Days team={team} meets={meets} /></Row>
      <Row label="Starts" htmlFor="meets-time">
        <input id="meets-time" className="ds-inline" type="time" step={60} required value={meets.time}
          onChange={(event) => event.currentTarget.value && change({ time: event.currentTarget.value })} />
      </Row>
      <Row label="Lasts" htmlFor="meets-length">
        <select id="meets-length" className="ds-inline" value={meets.minutes} onChange={(event) => change({ minutes: Number(event.target.value) })}>
          {[...new Set([...LENGTHS, meets.minutes])].sort((a, b) => a - b).map((minutes) => <option key={minutes} value={minutes}>{lengthText(minutes)}</option>)}
        </select>
      </Row>
      <Row label="In the city" hint="Members leave their day in time to arrive, then go back to it.">
        {"Members meet at " + placeName(meets.place) + " " + meetingWhen(meets, weekdayName) + "."}
      </Row>
      <button type="button" className="button quiet" onClick={() => setMeets(team, null, team.name + " no longer meets.")}>Remove the meeting</button>
    </Card>
  </Section>;
}
