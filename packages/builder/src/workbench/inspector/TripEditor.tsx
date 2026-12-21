// A daily trip edited in place in the Routine tab: from and to are places in the world, picked, never typed. Editing
// one leg of the day the agent's home and work give it keeps the rest of that day as its own trips.
import * as React from "react";
import { homePlaces, livesAt, setTrip, tripPlace, tripSites, tripsOf, TRAVEL_MODES, uid, validTrip, workPlaces, worksAt, type Person, type Society, type Trip } from "@noopolis/model";
import { Card, Note, Row } from "@noopolis/ui/react";
import { confirmChange, editProject, PlacePicker, type PlaceGroup } from "../shared/index.ts";
import { closeTripEditor } from "./trip-editor.ts";

/** Homes first, then work and school, then every other place a trip can go. */
function placeGroups(society: Society): PlaceGroup[] {
  const homes = homePlaces(society), jobs = workPlaces(society), listed = new Set([...homes, ...jobs].map((team) => team.id));
  return [{ label: "Homes", places: homes }, { label: "Work and school", places: jobs },
    { label: "Other places", places: tripSites(society).filter((site) => !listed.has(site.id) && site.groupType !== "Circle") }];
}

/** A new trip goes from home to work at 08:00, or, after the first, back home from where the day last went. */
function fresh(society: Society, person: Person): Trip {
  const day = tripsOf(society, person), home = livesAt(society, person)?.id ?? "", work = worksAt(society, person)?.id ?? "";
  const last = day.at(-1);
  return { id: uid("trip"), from: last ? last.to : home, to: last ? (home && home !== last.to ? home : day[0]?.from ?? "") : work,
    departure: last ? "17:30" : "08:00", minutes: 15, mode: "Walk", channels: [] };
}

const clock = (minute: number): string => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
const STAYS = [[30, "after 30 minutes"], [60, "after an hour"], [120, "after two hours"], [0, "no, it stays"]] as const;

/** Saves `next` (or removes the trip with `removeId`) into the agent's own trips, taking its planned day as a start.
 * A visit (`back` minutes there) also gets its way home. */
function save(personId: string, next: Trip | null, removeId?: string, back = 0): void {
  editProject((draft) => {
    const agent = draft.people.find((p) => p.id === personId);
    if (!agent) throw Error("This agent is no longer in the project.");
    setTrip(draft, agent, next, removeId);
    const home = livesAt(draft, agent)?.id, [h = 0, m = 0] = (next?.departure ?? "").split(":").map(Number);
    if (next && back && home && next.to !== home)
      setTrip(draft, agent, { ...next, id: uid("trip"), from: next.to, to: home, departure: clock(h * 60 + m + next.minutes + back), party: undefined });
  });
  closeTripEditor();
}

export function TripEditor({ society, person, tripId }: { society: Society; person: Person; tripId: string | null }): React.JSX.Element {
  const existing = tripId ? tripsOf(society, person).find((trip) => trip.id === tripId) : undefined;
  // The parent keys this editor by agent and trip, so it starts over for each one.
  const [trip, setTrip] = React.useState<Trip>(() => {
    const base = existing ?? fresh(society, person), sites = tripSites(society);
    return { ...base, from: tripPlace(base.from, person, sites) ?? base.from, to: tripPlace(base.to, person, sites) ?? base.to };
  });
  const [error, setError] = React.useState("");
  const home = livesAt(society, person)?.id, jobs = new Set(workPlaces(society).filter((team) => worksAt(society, person)?.id === team.id).map((team) => team.id));
  // A new trip somewhere other than home or work is a visit: it comes back home by itself unless told to stay.
  const visit = !existing && !!home && trip.to !== home && !jobs.has(trip.to);
  const [back, setBack] = React.useState(30);
  const groups = placeGroups(society);
  const set = (patch: Partial<Trip>): void => setTrip((current) => ({ ...current, ...patch }));
  const modes = [...new Set([...TRAVEL_MODES, trip.mode].filter((mode): mode is string => !!mode))];
  function submit(event: React.FormEvent): void {
    event.preventDefault();
    if (!trip.from || !trip.to || trip.from === trip.to) return setError("Pick two different places.");
    if (!validTrip(trip)) return setError("Pick a departure time.");
    try { save(person.id, trip, undefined, visit ? back : 0); } catch (problem) { setError(problem instanceof Error ? problem.message : String(problem)); }
  }
  return (
    <form className="trip-editor" aria-label={existing ? "Edit daily trip" : "New daily trip"} onSubmit={submit}>
      <Card>
        <Row label="From" htmlFor="trip-from">
          <PlacePicker id="trip-from" label="From" value={trip.from} groups={groups} empty="Choose a place…" onPick={(id) => set({ from: id })}/>
        </Row>
        <Row label="To" htmlFor="trip-to">
          <PlacePicker id="trip-to" label="To" value={trip.to} groups={groups} empty="Choose a place…" onPick={(id) => set({ to: id })}/>
        </Row>
        <Row label="Leaves at" htmlFor="trip-departure">
          <input id="trip-departure" className="ds-inline" type="time" required value={trip.departure} onChange={(event) => set({ departure: event.currentTarget.value })}/>
        </Row>
        <Row label="Goes by" htmlFor="trip-mode" hint="The trip takes as long as the streets make it.">
          <select id="trip-mode" className="ds-inline" value={trip.mode} onChange={(event) => set({ mode: event.currentTarget.value })}>
            {modes.map((mode) => <option key={mode}>{mode}</option>)}
          </select>
        </Row>
        {visit && (
          <Row label="Comes home" htmlFor="trip-back">
            <select id="trip-back" className="ds-inline" value={back} onChange={(event) => setBack(Number(event.currentTarget.value))}>
              {STAYS.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}
            </select>
          </Row>
        )}
      </Card>
      {error && <Note>{error}</Note>}
      <div className="trip-editor-actions">
        <button type="submit" className="button ink">{existing ? "Save trip" : "Add trip"}</button>
        <button type="button" className="button quiet" onClick={closeTripEditor}>Cancel</button>
        {existing && <button type="button" className="button quiet trip-remove" onClick={() =>
          confirmChange("Remove this trip?", "It leaves the agent's daily routine.", "Remove trip", () => save(person.id, null, existing.id))}>Remove</button>}
      </div>
    </form>
  );
}
