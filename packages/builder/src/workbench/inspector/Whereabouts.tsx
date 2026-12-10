// The Profile tab's Home and work section: where the agent lives and where it works or studies, picked from the
// places in the world (never typed), and the ordinary day that follows from them, as the live session plays it.
import * as React from "react";
import { dailyPlan, homePlaces, isHousehold, isSchool, livesAt, workHours, workPlaces, worksAt, type Person, type Society, type Team } from "@noopolis/model";
import { Card, Note, Row } from "@noopolis/ui/react";
import { editProject, PlacePicker } from "../shared/index.ts";

const clock = (minute: number): string => String(Math.floor(minute / 60) % 24).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");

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

/** What the agent's day looks like, in one line. */
function daySummary(society: Society, person: Person, work: Team | undefined): string {
  if (person.trips?.length) return "Follows its own daily trips (Routine tab).";
  const day = dailyPlan(society, person);
  if (!work) return "Spends the day at home.";
  if (!day.length) return "Choose where it lives to give it a commute.";
  const hours = workHours(work), lunch = day.find((trip) => trip.id === "lunch");
  const name = (id: string): string => society.teams.find((team) => team.id === id)?.name ?? id;
  return ["Leaves home " + day[0]?.departure, (isSchool(work) ? "school " : "works ") + clock(hours.start) + " to " + clock(hours.end),
    ...(lunch ? ["lunch at " + name(lunch.to)] : []), "home by " + clock(hours.end + 30)].join(", ") + ".";
}

export function Whereabouts({ society, person }: { society: Society; person: Person }): React.JSX.Element {
  const home = livesAt(society, person), work = worksAt(society, person);
  const homes = homePlaces(society), jobs = workPlaces(society);
  const child = person.householdRole === "child";
  const schools = jobs.filter(isSchool), others = jobs.filter((team) => !isSchool(team));
  const workLabel = child ? "Studies at" : "Works at";
  return (
    <Card>
      <Row label="Lives at" htmlFor="agent-home" hint="A home in this world. The agent sleeps here and leaves from here each morning.">
        <PlacePicker id="agent-home" label="Lives at" value={home?.id} groups={[{ label: "Homes", places: homes }]}
          {...(home ? {} : { empty: homes.length ? "Choose a home…" : "No homes in this world yet" })}
          onPick={(id) => { if (id) moveHome(person.id, id); }}/>
      </Row>
      <Row label={workLabel} htmlFor="agent-work" hint="A place in this world, or none. Its hours set the agent's day.">
        <PlacePicker id="agent-work" label={workLabel} value={work?.id} empty={child ? "No school" : "No job"}
          groups={child ? [{ label: "Schools", places: schools }, { label: "Other places", places: others }] : [{ label: "Workplaces", places: jobs }]}
          onPick={(id) => edit(person.id, (p) => { p.work = id || null; })}/>
      </Row>
      <Note>{daySummary(society, person, work)}</Note>
    </Card>
  );
}
