// Canal Ward's civic center: a city hall on its square with the courts, police, fire station and post office
// around it, and a theater and museum for the evenings. One resident who walks or cycles to work moves to each
// new place as its staff; everyone else keeps their routine. The registry turns it on with `civic: true`.
import type { Society } from "@noopolis/model";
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
