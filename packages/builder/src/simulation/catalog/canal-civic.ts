// Canal Ward's civic center: a city hall on its square with the courts, police, fire station and post office
// around it, and a theater and museum for the evenings. One resident who walks or cycles to work moves to each
// new place as its staff; everyone else keeps their routine. The registry turns it on with `civic: true`.
import { defaultCivicRoles, type Society } from "@noopolis/model";
import { installCivicPlaces, type CivicSite } from "../world/index.ts";

const center: CivicSite[] = [
  { id: "ward-hall", name: "Canal Ward City Hall", use: "city-hall", description: "The ward council meets here and residents come with their errands." },
  { id: "lock-square", name: "Lock Square", use: "plaza", description: "The square in front of City Hall, with its fountain and band kiosk." },
  { id: "ward-court", name: "Ward Courthouse", use: "courthouse", description: "Where the ward's disputes are heard." },
  { id: "ward-police", name: "Switchyard Police Station", use: "police-station", description: "The ward's police post, open day and night." },
  { id: "ward-fire", name: "Canal Fire Station", use: "fire-station", description: "The engine house that answers every call in the ward." },
  { id: "ward-post", name: "Ward Post Office", use: "post-office", description: "Letters, parcels and the ward's notices." },
  { id: "ward-theater", name: "Canal Playhouse", use: "theater", description: "Evening plays and concerts by the canal." },
  { id: "ward-museum", name: "Ward Museum", use: "museum", description: "The ward's history, from the first locks to the trams." },
];

/** Adds the civic center to a Canal Ward project, in its most central district. */
export function addCivicCenter(project: Society): void {
  const district = project.teams.find((team) => team.id === "switchyard") ?? project.teams.find((team) => !team.parentId);
  const parent = project.teams.some((team) => team.id === "civic-life") ? "civic-life" : null;
  installCivicPlaces(project, center, { parent, ...district ? { district: district.id } : {} });
}

const staffOf = (project: Society, site: string): string => {
  const person = project.people.find((p) => p.teamIds.includes(site));
  if (!person) throw Error("The civic center has no staff at " + site + ".");
  return person.id;
};

/**
 * Seats the ward council in City Hall with a few civic laws. The hall's clerk is the mayor, the police station's
 * officer and the court's judge hold their roles, and everyone else is a civilian who may read the code. The
 * agenda enacts a towpath litter law in the morning and the officer reports a mooring violation before noon.
 * The registry turns it on with `government: true`, after `civic: true`.
 */
export function addWardCouncil(project: Society): void {
  const mayor = staffOf(project, "ward-hall"), officer = staffOf(project, "ward-police"), judge = staffOf(project, "ward-court");
  for (const person of project.people)
    person.civicRole = person.id === mayor ? "mayor" : person.id === officer ? "police" : person.id === judge ? "judge" : "civilian";
  const subject = project.people.find((p) => p.civicRole === "civilian")?.id;
  project.civics = {
    roles: structuredClone([...defaultCivicRoles]),
    government: { name: "Canal Ward Council", seat: "ward-hall" },
    rulebook: {
      name: "Canal Ward Civic Code",
      rules: [
        { id: "lock-mooring", title: "No mooring at the locks", attributes: [], deontic: "must-not", aim: "moor a boat",
          conditions: "within ten meters of a lock gate", orElse: "a fine of 50 credits and the boat is moved", version: 1 },
        { id: "quiet-hours", title: "Quiet hours", attributes: [], deontic: "must-not", aim: "play amplified music outdoors",
          conditions: "between 22:00 and 07:00", orElse: "a warning, then a fine of 20 credits", version: 1 },
        { id: "towpath-cycling", title: "Towpath cycling", attributes: ["civilian"], deontic: "may", aim: "cycle on the canal towpaths",
          conditions: "at walking pace when pedestrians are present", orElse: "", version: 1 },
      ],
    },
    agenda: [
      { kind: "enact", id: "towpath-litter", tick: 24, by: mayor, rule: { id: "towpath-litter", title: "Clean towpaths", attributes: [],
        deontic: "must-not", aim: "leave litter on the towpaths or in the canal", conditions: "at any time", orElse: "a fine of 30 credits" } },
      { kind: "report", id: "mooring-report", tick: 48, by: officer, ruleId: "lock-mooring",
        ...(subject ? { subject } : {}), note: "A narrowboat was tied to the Switchyard lock gate." },
    ],
  };
}
