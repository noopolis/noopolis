// The V33 Add a system sheet as data (Design-Board v33 addsystem): the systems a world can take, each with the state
// this project holds and what it opens. Board entries this build has no model for stay listed with the reason, as
// the Systems overview lists them; nothing is shown as running that the project does not run.
import { bankingInstalled, type Society } from "@noopolis/model";
import { weatherSummary } from "./systems-panel-model.ts";

/** Window event that opens the Add a system sheet, sent by the Build panel's and the Building bar's Systems. */
export const OPEN_ADD_SYSTEM_EVENT = "noopolis:add-system";

export type SystemAction = "weather" | "measure" | "transit" | "banking" | "population";
export interface SystemRow { id: string; kind: string; name: string; detail: string; action?: SystemAction; unavailable?: string }

const plural = (n: number, one: string, many = one + "s"): string => `${n} ${n === 1 ? one : many}`;

/** The sheet's system cards and, below them, the two packages: banking and the population mix. */
export function addSystemRows(project: Society, transit: boolean): { cards: SystemRow[]; packages: SystemRow[] } {
  const lines = project.liveSession?.publicTransport?.lines?.length ?? 0;
  const cards: SystemRow[] = [
    { id: "weather", kind: "Services", name: "Weather service", detail: `${project.name} climate · ${weatherSummary(project)}`, action: "weather" },
    { id: "bulletin", kind: "Broadcasts", name: "TV bulletin", detail: "City TV · Scheduled news", unavailable: "This world has no newsroom model yet" },
    { id: "visits", kind: "Measure", name: "Visit counter", detail: "Watch-only counter · Visits and stays at a place", action: "measure" },
    { id: "linked", kind: "Linked worlds", name: "Shared weather", detail: "Weather shared with another world", unavailable: "This build links no other worlds yet" },
    ...transit ? [{ id: "transit", kind: "Transit", name: "Public transport", detail: lines ? plural(lines, "line") + " · Stops and timetables" : "No lines yet · Add a line", action: "transit" as const }] : [],
  ];
  const banking = bankingInstalled(project);
  return {
    cards,
    packages: [
      { id: "banking", kind: "Package", name: "Banking package", detail: banking ? "Cards, cash machines & pay · Active" : "Cards, cash machines & pay · Install", action: "banking" },
      { id: "population", kind: "Package", name: "Population rules", detail: `${plural(project.people.length, "resident")} · Set the mix`, action: "population" },
    ],
  };
}
