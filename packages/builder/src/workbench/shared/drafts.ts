// A new group or agent while it is set up. It is in the project from the first click, drawn on the map and the canvas,
// and the sidebar holds its short setup until it is confirmed, or cancelled, which takes it out again. A group whose
// building is chosen on a real city's map (a new one, or one moving from its Place tab) makes the map a chooser.
import { suggestRole, type RolePlace, type Society, type Team } from "@noopolis/model";
import { mapBuildingChoice, placedBuilding, streetOnMap, type PlaceChoice } from "../../worlds/contract/index.ts";
import { editProject } from "./project-edits.ts";

// Where the sidebar goes back to when a draft is cancelled.
export type InspectorTab = "about" | "live" | "look" | "relations" | "tools" | "simulation" | "routine" | "memory" | "memories" | "talk" | "phone"
  | "place" | "members" | "dynamics";
// `mobile` is whether the phone sheet was open, so cancelling a draft started from the Build panel closes it again.
export interface DraftReturn { selected: string | null | undefined; tab: InspectorTab | undefined; mobile?: boolean | undefined }

export interface GroupDraft {
  kind: "group";
  id: string;
  // The people it started with, made with it and taken out with it.
  people: string[];
  // Whether the name and purpose were typed, so a new type no longer renames them.
  named: boolean;
  described: boolean;
  // A name typed since the map last drew, which confirming draws.
  stale: boolean;
  back: DraftReturn;
  // Where the people who joined it from elsewhere lived or worked before, so cancelling puts them back.
  moved?: Moved[];
  // The Build flow that started it (V33 New home or New shop), which sets it up in steps.
  build?: "home" | "shop";
}

/** Someone who joined a group already in the project and so now lives or works there: where they did before. */
export interface Moved { person: string; key: "home" | "work"; was: string | null | undefined }

export interface AgentDraft {
  kind: "agent";
  id: string;
  // The group it joins, and whether it is set up inside that group's Members tab rather than on its own.
  group: string | null;
  inline: boolean;
  stale: boolean;
  back: DraftReturn;
}

export type Draft = GroupDraft | AgentDraft;

// A group choosing its building on the map: the kind of building that suits it.
export interface Placing { id: string; want: PlaceChoice["want"] }

/** The map choice the world offers now, if any: for the group being placed, while its setup or Place tab is open. */
export function placeChoice(ui: { placing?: Placing | null | undefined; selected?: string | null | undefined; tab?: string | undefined;
  inspectorOpen?: boolean | undefined; draft?: Draft | null | undefined }): PlaceChoice | null {
  const placing = ui.placing;
  if (!placing || !ui.inspectorOpen) return null;
  const drafting = ui.draft?.kind === "group" && ui.draft.id === placing.id;
  if (!drafting && (ui.selected !== placing.id || ui.tab !== "place")) return null;
  return {
    want: placing.want,
    pick: (building) => editProject((s) => {
      const team = s.teams.find((group) => group.id === placing.id);
      if (!team) throw Error("This group is no longer in the project.");
      team.mapBuilding = building;
      if (ui.draft?.kind === "group" && ui.draft.id === team.id) fitRoles(s, team, ui.draft.people);
    }, { redraw: true }),
  };
}

/** What a group's people work at, for their roles: its building's use (its lot's, or its map building's) and its name. */
export function rolePlace(s: Society, team: Team | undefined): RolePlace {
  if (!team) return {};
  const building = streetOnMap(s) ? team.mapBuilding ?? placedBuilding(s, team.id) : undefined;
  const use = team.buildingUse ?? (team.mapSymbol === "school" ? "school" : undefined);
  return { use: use ?? (building === undefined ? undefined : mapBuildingChoice(s, building)?.use), name: team.name };
}

/** Gives the people a new group started with roles that fit where it is now: the first runs it, the rest differ. */
export function fitRoles(s: Society, team: Team, people: readonly string[]): void {
  const place = rolePlace(s, team), taken: string[] = [];
  for (const id of people) {
    const person = s.people.find((p) => p.id === id);
    if (!person) continue;
    person.role = suggestRole(team.groupType, place, taken, () => 0);
    taken.push(person.role);
  }
}
