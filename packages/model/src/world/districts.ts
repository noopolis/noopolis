// The normalized world graph: districts (realm, polity, axis overrides), places (stable ids in one district) and
// corridors between places. References point one way: place -> district -> realm/polity; corridor -> places.
import { behaviorRefSchema } from "../behavior/behavior.ts";
import type { District, Society } from "../project/schema.ts";
import { knownBlueprint } from "./blueprints.ts";
import { districtRecord, knownSkin, setDistrictOverride } from "./axes.ts";
import { knownLayout } from "./layouts.ts";

// Every district is in a realm; one that names none is in the primary realm.
export const primaryRealm = "primary";
export const districtRealm = (district: District): string => district.realmId ?? primaryRealm;

/** Every id a corridor may connect: declared places, outdoor places and groups laid out as places. */
export function placeIds(s: Society): Set<string> {
  return new Set([...(s.places ?? []), ...(s.outdoorPlaces ?? []), ...s.teams].map((place) => place.id));
}

export interface DistrictEdit {
  realmId?: string | undefined;
  polityId?: string | undefined;
  layout?: string | undefined;
  skin?: string | undefined;
  behavior?: string | undefined;
}

/**
 * Sets a district's realm, polity and axis overrides; an empty value clears that field. A record left with only
 * its id is removed unless a place lies in it.
 */
export function editDistrict(s: Society, id: string, edit: DistrictEdit): void {
  for (const axis of ["layout", "skin", "behavior"] as const) setDistrictOverride(s, id, axis, edit[axis]);
  const placement = { realmId: edit.realmId === primaryRealm ? undefined : edit.realmId, polityId: edit.polityId };
  let record = districtRecord(s, id);
  if (!record && (placement.realmId || placement.polityId)) (s.districts ??= []).push(record = { id });
  if (!record) return;
  for (const key of ["realmId", "polityId"] as const) {
    const value = placement[key];
    if (value) record[key] = value;
    else delete record[key];
  }
  const kept = record;
  if (Object.keys(kept).length === 1 && !(s.places ?? []).some((place) => place.districtId === id)) {
    s.districts = (s.districts ?? []).filter((district) => district !== kept);
    if (!s.districts.length) delete s.districts;
  }
}

const fail = (reason: string): never => {
  throw new Error("This file contains an invalid society design: " + reason);
};
const unique = (ids: readonly string[], what: string): void => {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) fail("two " + what + " share the id " + id + ".");
    seen.add(id);
  }
};

/**
 * Checks the three world axes on the project and its groups (layouts against the layout registry, skins against
 * the skin registry, blueprints against the blueprint registry, behaviors as behavior references) and the
 * normalized districts, places and corridors. Node ids are every graph node's id, so places never collide with them.
 */
export function checkWorldAxes(s: Society, nodes: readonly { id?: unknown }[]): void {
  for (const node of [s, ...s.teams]) {
    if (node.worldLayout !== undefined && !knownLayout(node.worldLayout)) fail("unknown layout " + node.worldLayout + ".");
    if (node.sceneRenderer !== undefined && !knownSkin(node.sceneRenderer)) fail("unknown skin " + node.sceneRenderer + ".");
    if (node.blueprint !== undefined && !knownBlueprint(node.blueprint)) fail("unknown world preset " + node.blueprint + ".");
    if (node.behavior !== undefined && !behaviorRefSchema.safeParse(node.behavior).success) fail("unknown behavior " + node.behavior + ".");
  }
  const realms = new Set([primaryRealm, ...(s.realms ?? []).map((realm) => realm.id)]);
  const polities = new Set((s.polities ?? []).map((polity) => polity.id));
  const districts = s.districts ?? [];
  unique(districts.map((district) => district.id), "districts");
  for (const district of districts) {
    if (!realms.has(districtRealm(district))) fail("district " + district.id + " is in an unknown realm.");
    if (district.polityId !== undefined && !polities.has(district.polityId)) fail("district " + district.id + " names an unknown polity.");
    if (district.layout !== undefined && !knownLayout(district.layout)) fail("district " + district.id + " names an unknown layout.");
    if (district.skin !== undefined && !knownSkin(district.skin)) fail("district " + district.id + " names an unknown skin.");
    if (district.behavior !== undefined && !behaviorRefSchema.safeParse(district.behavior).success)
      fail("district " + district.id + " names an unknown behavior.");
  }
  const districtIds = new Set(districts.map((district) => district.id));
  const places = s.places ?? [];
  const nodeIds = new Set(nodes.map((node) => node.id));
  unique([...places, ...(s.outdoorPlaces ?? [])].map((place) => place.id), "places");
  for (const place of places) {
    if (nodeIds.has(place.id)) fail("place " + place.id + " shares its id with a group or agent.");
    if (!districtIds.has(place.districtId)) fail("place " + place.id + " is in an unknown district.");
  }
  const endpoints = placeIds(s);
  unique((s.corridors ?? []).map((corridor) => corridor.id), "corridors");
  for (const corridor of s.corridors ?? [])
    for (const end of [corridor.fromPlaceId, corridor.toPlaceId])
      if (!endpoints.has(end)) fail("corridor " + corridor.id + " connects the unknown place " + end + ".");
}

type Loose = Record<string, unknown>;
const isLoose = (value: unknown): value is Loose => !!value && typeof value === "object" && !Array.isArray(value);
const looseList = (value: unknown): Loose[] => (Array.isArray(value) ? value.filter(isLoose) : []);

/**
 * A copy of a saved design without world presets the registry no longer has (a layout, skin or blueprint that was
 * removed or renamed), so the design opens on the default world instead of failing validation.
 */
export function withoutRetiredWorldAxes(input: unknown): unknown {
  const s: unknown = structuredClone(input);
  if (!isLoose(s)) return input;
  const drop = (record: Loose, field: string, known: (id: string) => boolean): void => {
    const value = record[field];
    if (typeof value === "string" && !known(value)) delete record[field];
  };
  for (const node of [s, ...looseList(s.teams)]) {
    drop(node, "worldLayout", knownLayout);
    drop(node, "sceneRenderer", knownSkin);
    drop(node, "blueprint", knownBlueprint);
  }
  for (const district of looseList(s.districts)) {
    drop(district, "layout", knownLayout);
    drop(district, "skin", knownSkin);
  }
  return s;
}
