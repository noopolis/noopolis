// The Profile tab's Home and work section: where the agent lives and where it works or studies, picked from the
// places in the world (never typed), and the ordinary day that follows from them, as the live session plays it.
import * as React from "react";
import { homePlaces, hoursOf, isHousehold, isSchool, isStationary, livesAt, workPlaces, worksAt, type Person, type Society, type Team, isMinor } from "@noopolis/model";
import { Card, Note, Row, ToggleSwitch } from "@noopolis/ui/react";
import { editProject, PlacePicker } from "../shared/index.ts";
import { clock, daySummary } from "./whereabouts-summary.ts";

const edit = (id: string, change: (person: Person, society: Society) => void): void =>
  editProject((society) => {
    const person = society.people.find((p) => p.id === id);
    if (!person) throw Error("This agent is no longer in the project.");
    change(person, society);
  }, { redraw: true });

/** Moving home: the agent leaves its household for the one it picks, in the same place in its group list. */
const moveHome = (id: string, home: string): void =>
  edit(id, (person, society) => {
    const households = new Set(society.teams.filter(isHousehold).map((team) => team.id));
    const at = person.teamIds.findIndex((group) => households.has(group));
    const rest = person.teamIds.filter((group) => !households.has(group));
    rest.splice(at < 0 ? rest.length : at, 0, home);
    person.teamIds = rest;
    delete person.home;
  });

/** The hours kept at work or school, the place's own until changed here. */
function Hours({ person, work }: { person: Person; work: Team }): React.JSX.Element {
  const { start, end } = hoursOf(person, work);
  const set = (at: 0 | 1, time: string): void => {
    if (!/^\d{2}:\d{2}$/u.test(time)) return;
    const next: [string, string] = [clock(start), clock(end)];
    next[at] = time;
    edit(person.id, (p) => { p.hours = next; });
  };
  return (
    <Row label="Hours" htmlFor="agent-hours-start" hint={person.hours ? "Its own hours." : "The hours " + work.name + " keeps."}>
      <span className="whereabouts-hours">
        <input id="agent-hours-start" className="ds-inline" type="time" aria-label="Starts at" value={clock(start)} onChange={(event) => set(0, event.currentTarget.value)}/>
        <span aria-hidden="true">to</span>
        <input className="ds-inline" type="time" aria-label="Ends at" value={clock(end)} onChange={(event) => set(1, event.currentTarget.value)}/>
      </span>
    </Row>
  );
}

export function Whereabouts({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const home = livesAt(society, person), work = worksAt(society, person);
  const homes = homePlaces(society), jobs = workPlaces(society);
  const child = isMinor(person);
  const schools = jobs.filter(isSchool), others = jobs.filter((team) => !isSchool(team));
  // A stationary body is built into its post: it has no home to go to, no hours and no trips.
  const fixed = isStationary(person), workLabel = fixed ? "Post" : child ? "Studies at" : "Works at";
  return (
    <>
    <Card>
      {!fixed && <Row label="Lives at" htmlFor="agent-home" hint="Where they sleep and start each day.">
        <PlacePicker id="agent-home" label="Lives at" value={home?.id} groups={[{ label: "Homes", places: homes }]}
          {...(home ? {} : { empty: homes.length ? "Choose a home…" : "No homes in this world yet" })}
          onPick={(id) => { if (id) moveHome(person.id, id); }}/>
      </Row>}
      <Row label={workLabel} htmlFor="agent-work" hint={fixed ? "Where it is built in. It never leaves." : "Where they go each weekday."}>
        <PlacePicker id="agent-work" label={workLabel} value={work?.id} empty={child ? "No school" : "No job"}
          groups={child ? [{ label: "Schools", places: schools }, { label: "Other places", places: others }] : [{ label: "Workplaces", places: jobs }]}
          onPick={(id) => edit(person.id, (p) => { p.work = id || null; })}/>
      </Row>
      {work && !person.trips && !fixed && <Hours person={person} work={work}/>}
      <div className="ds-switches">
        <ToggleSwitch label="Stays at its post" checked={fixed}
          description={fixed ? "Built into its post: it never walks, and only its arms and head move." : "For a body fixed in place, such as a counter machine, a kiosk or a reception desk."}
          onCheckedChange={(on) => edit(person.id, (p) => { if (on) { p.stationary = true; delete p.trips; } else delete p.stationary; })}/>
      </div>
    </Card>
    <Note>{daySummary(society, person, work)}</Note>
    </>
  );
}
