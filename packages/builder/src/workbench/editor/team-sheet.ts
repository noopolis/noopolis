// The V33 Team graph side sheet for one overview node: a title, a subtitle, a picture and up to three rows, read from
// the design only. A row whose node is also in the overview opens that node's sheet.
import { isHousehold, workPlaces, type Person, type Society, type Team } from "@noopolis/model";
import { count } from "@noopolis/ui";
import type { TeamOverviewModel } from "./team-overview.ts";

export type SheetKind = "person" | "household" | "city" | "place";
export type SheetArt = "bank" | "hall" | "work" | "home" | "city";
export type RowIcon = "home" | "person" | "globe" | "bank" | "org" | "desk";
export interface SheetRow { key: string; icon: RowIcon; title: string; detail: string; open?: string | undefined }
export interface TeamSheet { id: string; kind: SheetKind; title: string; subtitle: string; art: SheetArt; rows: SheetRow[]; person?: Person | undefined }

const ROWS = 3;
const words = (use: string | undefined): string => use ? use.charAt(0).toUpperCase() + use.slice(1).replace(/-/g, " ") : "Place";
const placeArt = (team: Team | undefined): SheetArt => team?.buildingUse === "bank" ? "bank" : team?.buildingUse === "city-hall" ? "hall" : "work";
const placeIcon = (team: Team | undefined): RowIcon => team?.buildingUse === "bank" ? "bank" : team?.buildingUse === "city-hall" ? "org" : "desk";
const firstName = (p: Person): string => p.name.split(/\s+/)[0] || p.name;
const names = (list: string[]): string => list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];

/** The sheet of an overview node, or null when the id is not one of its nodes. */
export function teamSheet(s: Society, model: TeamOverviewModel, id: string): TeamSheet | null {
  const shown = new Set([model.hub.id, model.household.id, ...model.places.map((p) => p.id), ...model.household.members.map((m) => m.id)]);
  if (!shown.has(id)) return null;
  const team = (tid: string | null | undefined): Team | undefined => s.teams.find((t) => t.id === tid);
  const places = new Set(workPlaces(s).map((t) => t.id));
  const staff = (t: Team): Person[] => s.people.filter((p) => p.teamIds.includes(t.id));
  const open = (target: string): string | undefined => (shown.has(target) ? target : undefined);
  if (id === model.hub.id) return {
    id, kind: "city", title: s.name, subtitle: "City · " + model.hub.detail, art: "city",
    rows: model.places.map((p) => ({ key: p.id, icon: placeIcon(team(p.id)), title: p.name, detail: p.detail, open: p.id })),
  };
  if (id === model.household.id) {
    const home = team(id), members = s.people.filter((p) => p.teamIds.includes(id));
    return {
      id, kind: "household", title: model.household.name, art: "home",
      subtitle: [team(home?.parentId)?.name, count(members.length, "member")].filter(Boolean).join(" · "),
      rows: members.slice(0, ROWS).map((p) => ({ key: p.id, icon: "person", title: firstName(p), detail: p.role || "Resident", open: open(p.id) })),
    };
  }
  const person = s.people.find((p) => p.id === id);
  if (person) {
    const home = person.teamIds.map(team).find((t) => !!t && isHousehold(t));
    const work = person.teamIds.map(team).find((t) => !!t && places.has(t.id) && !isHousehold(t));
    const housemates = home ? s.people.filter((p) => p.id !== person.id && p.teamIds.includes(home.id)).map(firstName) : [];
    const rows: SheetRow[] = [];
    if (home) rows.push({ key: home.id, icon: "home", title: home.name, detail: housemates.length ? "Lives with " + names(housemates) : "Lives here", open: open(home.id) });
    if (work) rows.push({ key: work.id, icon: "person", title: work.name, detail: (person.role || "Works") + " here", open: open(work.id) });
    return {
      id, kind: "person", title: person.name, art: placeArt(work), person, rows,
      subtitle: [person.role, team(home?.parentId)?.name].filter(Boolean).join(" · "),
    };
  }
  const place = team(id);
  if (!place) return null;
  const crew = staff(place);
  const rows: SheetRow[] = crew.slice(0, ROWS - 1).map((p) => ({ key: p.id, icon: "person", title: p.name, detail: p.role || "Staff", open: open(p.id) }));
  rows.push({ key: model.hub.id, icon: "globe", title: s.name, detail: team(place.parentId)?.name ?? "City", open: model.hub.id });
  return { id, kind: "place", title: place.name, subtitle: words(place.buildingUse) + " · " + count(crew.length, "staff", "staff"), art: placeArt(place), rows };
}
