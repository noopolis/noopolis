// What the society and group forms change about a node's world: a world preset (blueprint), or its layout,
// skin and behavior one by one, and a district's realm, polity and overrides. An empty choice clears the field.
import {
  applyBlueprint, editDistrict, knownBlueprint, ownLayout, ownSkin, setBehavior, setLayout, setSkin, type DistrictEdit, type GraphNode, type PlaceAffordance,
  type Society, type Team,
} from "@noopolis/model";
import { streetOnMap } from "../../worlds/contract/index.ts";

export interface WorldEdit {
  // A blueprint id: applies layout and skin together. Empty applies the layout and skin choices below.
  blueprint: string;
  layout: string;
  skin: string;
  // A behavior reference, or empty for the parent's (the project's: today's defaults). Undefined leaves it.
  behavior?: string | undefined;
  // The project's area of its real city (an area id), empty for the whole map, "drawn" to keep a drawn polygon.
  // Undefined leaves it.
  mapArea?: string | undefined;
  // The district record of a district group. Undefined leaves it.
  district?: DistrictEdit | undefined;
}

const isProject = (s: Society, node: GraphNode): boolean => node === s || node.id === s.rootGroupId;

/** Why a group cannot take a world, skin or layout of its own: a world on a real city's map draws every district on that
 *  one map in one look, so a world applies to the whole city only. Undefined when it can. */
export function districtWorldBlocked(s: Society, node: GraphNode): string | undefined {
  if (isProject(s, node) || !streetOnMap(s)) return undefined;
  return node.name + " shares the city's map and looks. Apply a world to the whole city.";
}

/** Applies a world edit to a group or the project, one axis at a time, so a cleared choice really clears. */
export function applyWorldEdit(s: Society, node: Society | Team, edit: WorldEdit): void {
  const changes = knownBlueprint(edit.blueprint) || (edit.skin || undefined) !== ownSkin(s, node) || (edit.layout || undefined) !== ownLayout(s, node);
  const blocked = changes ? districtWorldBlocked(s, node) : undefined;
  if (blocked) throw Error(blocked);
  if (knownBlueprint(edit.blueprint)) applyBlueprint(s, node, edit.blueprint);
  else {
    setSkin(s, node, edit.skin || undefined);
    setLayout(s, node, edit.layout || undefined);
  }
  if (edit.behavior !== undefined) {
    if (isProject(s, node)) setBehavior(s, edit.behavior || undefined);
    else if (edit.behavior) (node as Team).behavior = edit.behavior;
    else delete (node as Team).behavior;
  }
  if (edit.district && !isProject(s, node)) editDistrict(s, node.id, edit.district);
  if (edit.mapArea !== undefined && isProject(s, node) && edit.mapArea !== "drawn") {
    if (edit.mapArea) s.mapArea = { area: edit.mapArea, ...(s.mapArea?.crop ? { crop: true } : {}) };
    else delete s.mapArea;
  }
}

/** Whether the form shows a group's district fields: a district landmark or a circle of places. */
export const isDistrictGroup = (team: { mapSymbol?: string | undefined; groupType?: string | undefined } | null | undefined): boolean =>
  team?.mapSymbol === "district" || team?.groupType === "Circle";

// Fields a group edit may clear: undefined removes the saved value.
type Clearable = "groupType" | "mapSymbol" | "buildingUse" | "cityDistrict" | "prompt";
interface TeamFields extends Pick<Team, "id" | "name" | "description" | "parentId" | "color" | "mode" | "dynamics"> {
  leadId: string | null;
}
export type TeamEdit = TeamFields & { [K in Clearable]?: string | undefined } & { affordances?: PlaceAffordance[] | undefined }
  & { mapBuilding?: number | undefined };

// A group edit leaves out the optional fields it clears.
export function teamOf(edit: TeamEdit, previous: Team | null): Team {
  const { groupType, mapSymbol, buildingUse, cityDistrict, prompt, affordances, mapBuilding, ...base } = edit;
  const team: Team = previous ? { ...previous, ...base } : base;
  const fields = { groupType, mapSymbol, buildingUse, cityDistrict, prompt };
  for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
    const value = fields[key];
    if (value === undefined) delete team[key];
    else team[key] = value;
  }
  if (affordances === undefined) delete team.affordances;
  else team.affordances = affordances;
  if (mapBuilding === undefined) delete team.mapBuilding;
  else team.mapBuilding = mapBuilding;
  return team;
}

/** Saves a group form: the group's fields, then its world one axis at a time, for a new group as for an old one. A
 *  form that shows no world fields leaves the world as it is. */
export function saveGroup(s: Society, edit: TeamEdit, previous: Team | null, world: WorldEdit | undefined): Team {
  const team = teamOf(edit, previous);
  if (previous) s.teams[s.teams.indexOf(previous)] = team;
  else s.teams.push(team);
  if (world) applyWorldEdit(s, team.id === s.rootGroupId ? s : team, world);
  return team;
}
