// Renders real Pompeii house plans (surveyed P-LOD and reconstructed Roman types) inside cutaways
// so exterior roofs, eye-level atrium views, and cutaways all show the exact same wall plan with zero modern props.
import {
  citySolids, frameBox, inFootprint, planFootprint, toPlan,
  type CitySolids, type FloorFixtures, type MeshFace, type PlaceFrame, type Point2, type Point3,
} from "../../../shared/layout/index.ts";
import type { RoomUse } from "./ancient-house-plan.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y, PEOPLE_SCALE, RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { boxOf, insidePoint, nearestOnRing } from "./city-map-plane.ts";
import {
  POMPEII_BAKERY_SPECS, POMPEII_HOSPITIA_SPECS, POMPEII_THERMOPOLIA_SPECS,
} from "./pompeii-food-trade-data.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse, type PompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiWorkLabels } from "./pompeii-work-house-fittings.ts";
import { pompeiiBathsOpenFinish, pompeiiWorkOpenFinish } from "./pompeii-work-leisure-kit.ts";
import { pompeiiWorkSpec, type CutawayLabelSpec } from "./pompeii-work-registry.ts";
import { pompeiiInteriorFinishes } from "./skin-pompeii-interiors.ts";
import { pompeiiGardenLabels } from "./pompeii-garden-kit.ts";
import type { StreetBuilding } from "./street-scene.ts";

export type { CutawayLabelSpec } from "./pompeii-work-registry.ts";

interface VisitEntry { building: StreetBuilding; shell: CitySolids }
interface VisitSource<V extends VisitEntry = VisitEntry> {
  pick(origin: readonly [number, number, number], toward: readonly [number, number, number]): string | null;
  title(id: string): string | undefined;
  open(id: string): V | undefined;
}

const MAP_PREFIX = "map/";
const mapId = (index: number): string => MAP_PREFIX + index;
function mapIndex(id: string): number | undefined {
  if (!id.startsWith(MAP_PREFIX)) return undefined;
  const index = Number(id.slice(MAP_PREFIX.length));
  return Number.isInteger(index) && index >= 0 ? index : undefined;
}

/** Interior wall cap height in metres for Roman house cutaways (clears doorway lintels at 2.56 m and frescoes). */
export const CUTAWAY_WALL_CAP = 3.05;
/** Interior wall cap height in scene units (2.4 m per unit). */
export const CUTAWAY_LEVEL_H = CUTAWAY_WALL_CAP / CITY_UNIT;

const USE_LABEL: Partial<Record<RoomUse, string>> = {
  fauces: "Fauces",
  atrium: "Atrium",
  tablinum: "Tablinum",
  peristyle: "Peristylium",
  garden: "Viridarium",
  triclinium: "Triclinium",
  kitchen: "Culina",
  ala: "Ala",
  taberna: "Taberna",
  bakery: "Pistrinum",
  shop: "Taberna",
};

const LABEL_PRIORITY: readonly RoomUse[] = [
  "fauces", "atrium", "tablinum", "peristyle", "garden", "triclinium", "ala", "kitchen", "bakery", "taberna", "shop",
];

function defaultLabels(plan: PompeiiHouse): CutawayLabelSpec[] {
  const out: CutawayLabelSpec[] = [];
  const used = new Set<string>();
  const counts = new Map<string, number>();
  const ordered = [...plan.rooms].filter((r) => !r.upper).sort((a, b) => {
    const pa = LABEL_PRIORITY.indexOf(a.use), pb = LABEL_PRIORITY.indexOf(b.use);
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
  });
  for (const room of ordered) {
    if (out.length >= 8) break;
    const base = USE_LABEL[room.use];
    if (!base) continue;
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    if (n > 2 || (room.use === "taberna" && n > 1)) continue;
    const name = n === 1 ? base : `${base} II`;
    if (used.has(name)) continue;
    used.add(name);
    const [l, r, near, far] = boxOf(room.ring);
    const local: Point2 = room.use === "atrium" || room.use === "peristyle" || room.use === "garden"
      ? [(l + r) * 0.5, (near + far) * 0.5]
      : insidePoint(room.ring);
    out.push({ name, local });
  }
  return out;
}

export const CURATED_CUTAWAY_LABELS: Readonly<Record<string, readonly CutawayLabelSpec[]>> = {
  "r7-i1-p36": [
    { name: "Bread Shop (VII.1.37)", local: [5.1, -8.0] },
    { name: "Mill Court & Brick Oven", local: [4.8, -0.3] },
    { name: "Kneading Room", local: [0.8, -8.0] },
    { name: "Shaping Room", local: [-1.5, 1.5] },
    { name: "Mule Stable (Stabulum)", local: [-1.0, 8.2] },
    { name: "Domestic Triclinium", local: [5.8, 6.4] },
  ],
  "r1-i8-p9": [
    { name: "Thermopolium Bar (12 Dolia)", local: [-2.1, -9.7] },
    { name: "Back Dining Room", local: [-3.5, -4.3] },
    { name: "Formal Triclinium", local: [0.9, -3.9] },
    { name: "Central Hall", local: [1.1, 2.4] },
    { name: "Culina", local: [-4.0, -0.4] },
    { name: "Viridarium", local: [-1.7, 14.5] },
  ],
  "r7-i12-p18": [
    { name: "East Vestibule (VII.12.18)", local: [-1.6, -1.6] },
    { name: "Central Corridor", local: [0.0, 0.4] },
    { name: "Cella I", local: [-2.3, 2.7] },
    { name: "Cella II", local: [-0.3, 2.7] },
    { name: "Cella III", local: [1.8, 2.7] },
    { name: "Cella IV", local: [0.1, -2.5] },
    { name: "Cella V", local: [1.9, -2.7] },
    { name: "South Vestibule (VII.12.19)", local: [-3.2, -0.7] },
  ],
  "r7-i12-p20": [
    { name: "Upper-Floor Stair (VII.12.20)", local: [-4.5, 1.8] },
    { name: "Under-Stair Latrine", local: [-3.8, 1.8] },
  ],
};

/** Returns an unblocked P-LOD street door in world units when a Pompeii building has a surveyed house plan. */
export function pompeiiStreetDoor(map: CityMap, building: MapBuilding | undefined): Point2 | undefined {
  if (map.city !== "pompeii" || !building) return undefined;
  const plan = pompeiiHouse(building);
  if (!plan) return undefined;
  const ring = building.rings[0];
  if (!ring?.length) return undefined;
  for (const [from, , lx, lz] of plan.doors) {
    if (from !== "street") continue;
    const wp = plan.world(lx, lz);
    const hit = nearestOnRing(wp, ring);
    const probe: Point2 = [hit.at[0] + hit.normal[0] * 0.35, hit.at[1] + hit.normal[1] * 0.35];
    const blocked = map.buildingsNear(probe[0], probe[1]).some(
      (o) => o.index !== building.index && !o.hidden && !o.outline && inFootprint(probe, o.rings),
    );
    if (!blocked) return wp;
  }
  return undefined;
}

function mergeLabels(plan: PompeiiHouse, building?: MapBuilding): CutawayLabelSpec[] {
  const work = pompeiiWorkLabels(plan, building);
  if (!work?.length) return defaultLabels(plan);
  if (!plan.domus) return work;
  const seen = new Set(work.map((l) => l.name));
  const out = [...work];
  for (const label of defaultLabels(plan)) {
    if (out.length >= 8) break;
    if (seen.has(label.name)) continue;
    seen.add(label.name);
    out.push(label);
  }
  return out;
}

/** Builds cutaway FloorFixtures carrying the exact Pompeii house interior geometry in frame-local coordinates. */
export function pompeiiHouseCutawayFixtures(
  plan: PompeiiHouse,
  buildingBase: number,
  frame: PlaceFrame,
  customLabels?: readonly CutawayLabelSpec[],
  building?: MapBuilding,
): FloorFixtures[] {
  const floorBase = frame.levels[0] ?? (GROUND_Y + buildingBase + plan.sill);
  const toLocal = (p: readonly number[]): Point3 => {
    const world = housePoint(plan, buildingBase, p);
    const [px, , pz] = toPlan(frame, world);
    return [px - frame.x, world[1] - floorBase, pz - frame.z];
  };
  const wallCap = plan.special === "stair" ? 3.65 : CUTAWAY_WALL_CAP;
  let builtFaces: MeshFace[] | undefined;
  const cutawayFaces = (): MeshFace[] => {
    if (!builtFaces) {
      const mesh = pompeiiHouseMesh(plan, true, undefined, { wallCap, building });
      builtFaces = mesh.faces.map((face) => ({ ...face, points: face.points.map(toLocal) }));
    }
    return builtFaces;
  };
  const labelSpecs = [...(customLabels ?? CURATED_CUTAWAY_LABELS[plan.id] ?? mergeLabels(plan, building)), ...pompeiiGardenLabels(plan)];
  const labels: FloorFixtures["labels"] = labelSpecs.map(({ name, local: [lx, lz] }) => ({
    name,
    at: toLocal([lx, 1.35, lz]),
  }));
  return [{ replacesFloor: true, faces: [], cutawayFaces, labels }];
}

/** Returns FootprintInput overrides for a placed Pompeii society household backed by a real house plot. */
export function domusCutawayOverrides(map: CityMap, building: MapBuilding | undefined): {
  openFloors: readonly number[];
  storeys: number;
  levels: readonly number[];
  fixtures: (frame: PlaceFrame) => FloorFixtures[];
} | undefined {
  if (map.city !== "pompeii" || !building) return undefined;
  const plan = pompeiiHouse(building);
  if (!plan) return undefined;
  const floorBase = GROUND_Y + (map.hasTerrain ? building.base : 0) + plan.sill;
  const levelH = plan.special === "stair" ? 3.65 / CITY_UNIT : CUTAWAY_LEVEL_H;
  return {
    openFloors: [0],
    storeys: 1,
    levels: [floorBase, floorBase + levelH],
    fixtures: (frame) => pompeiiHouseCutawayFixtures(plan, building.base, frame, undefined, building),
  };
}

const GENERIC_TITLES = new Set(["Workshop", "Shop", "Ruin", "Office building", "Warehouse", "Canal house", "Officina"]);

function cleanDomusTitle(raw: string | undefined, plan: PompeiiHouse, building?: MapBuilding): string {
  const spec = pompeiiWorkSpec(plan, building);
  if (raw && !raw.endsWith("\\") && !GENERIC_TITLES.has(raw)) return raw;
  if (spec) return spec.title;
  if (plan.id === "r1-i6-p15") return "Casa dei Ceii (I.6.15)";
  if (plan.special === "lupanar") return "Lupanar (VII.12.18)";
  if (plan.special === "stair") return "Lupanar Stair Entry (VII.12.20)";
  if (POMPEII_HOSPITIA_SPECS[plan.id]) return "Hospitium";
  if (POMPEII_BAKERY_SPECS[plan.id]) return "Pistrinum";
  if (POMPEII_THERMOPOLIA_SPECS[plan.id]) return "Thermopolium";
  if (plan.planKind === "atrium-peristyle") return "Roman Peristyle Domus";
  if (plan.planKind === "atrium") return "Roman Atrium Domus";
  return plan.rooms.some((r) => r.use === "taberna" || r.use === "shop") ? "Taberna" : "Roman House";
}

function visitDescription(plan: PompeiiHouse): string {
  if (plan.special === "lupanar") return "Lupanar (VII.12.18): five ground-floor masonry-bed cells and corridor";
  if (plan.special === "stair") return "Lupanar Stair Entry (VII.12.20): upper-floor timber stair and under-stair latrine";
  if (POMPEII_HOSPITIA_SPECS[plan.id]) return "Roman hospitium and travelers' inn";
  if (POMPEII_BAKERY_SPECS[plan.id]) return "Roman pistrinum with lava grain mills and brick bread oven";
  if (POMPEII_THERMOPOLIA_SPECS[plan.id]) return "Roman thermopolium hot-food counter with inset dolia";
  if (plan.planKind === "atrium-peristyle") return "Roman atrium-peristyle domus";
  if (plan.planKind === "atrium") return "Roman atrium domus";
  return "Roman taberna and dwelling";
}

function openPompeiiDomusVisit(map: CityMap, b: MapBuilding, plan: PompeiiHouse, rawTitle?: string): VisitEntry {
  const id = mapId(b.index);
  const floor = GROUND_Y + (map.hasTerrain ? b.base : 0) + plan.sill;
  const ceiling = floor + (plan.special === "stair" ? 3.65 / CITY_UNIT : CUTAWAY_LEVEL_H);
  const sdoor = plan.doors.find(([from]) => from === "street");
  const door: Point2 = sdoor ? plan.world(sdoor[2], sdoor[3]) : (b.rings[0]?.[0] ?? b.centre);
  const footprint = planFootprint({
    rings: b.rings, door, base: floor, eave: ceiling, levels: [floor, ceiling],
    storeys: 1, openFloors: [0], fill: false,
    kind: plan.domus ? "house" : "office", scale: RESIDENT_SCALE, body: PEOPLE_SCALE,
    floors: [[]], spare: () => ({ type: "storage", name: "Cella", people: [] }),
    fixtures: (frame) => pompeiiHouseCutawayFixtures(plan, b.base, frame, undefined, b),
  });
  const shell = citySolids();
  shell.tag(id);
  for (const face of pompeiiHouseMesh(plan, false).faces) {
    shell.surface(face.points.map((p) => housePoint(plan, b.base, p)), face.paint, id, face.figure, face.shade);
  }
  const { frame } = footprint;
  const [l, r, n, f] = frameBox(frame), x = (l + r) * 0.5, z = (n + f) * 0.5;
  const top = housePoint(plan, b.base, [0, plan.height + 0.38, 0])[1];
  const spec = pompeiiWorkSpec(plan, b);
  const isBath = spec?.kind === "suburban-baths" || spec?.kind === "sarno-baths" || spec?.kind === "republican-baths";
  const finish = isBath ? pompeiiBathsOpenFinish
    : spec && !plan.domus ? pompeiiWorkOpenFinish
    : pompeiiInteriorFinishes[plan.planKind === "atrium-peristyle" ? "peristyle-domus" : plan.planKind === "atrium" ? "atrium-domus" : "taberna-house"];
  const building: StreetBuilding = {
    id, name: cleanDomusTitle(rawTitle ?? b.name, plan, b), kind: plan.domus ? "house" : "office", use: b.use,
    members: [], plan: { floors: footprint.floors }, frame, district: "", x, z, side: 1, childSkin: null,
    cityArchitecture: "roman",
    shell: { width: r - l, depth: f - n, base: floor, height: Math.max(1, top - floor), first: 0, end: 0 },
    entrance: [door[0], WALK_Y, door[1]], anchor: [x, top + 0.4, z], unitSites: [],
    visit: spec?.visit ?? visitDescription(plan),
    ...(finish && { finish }),
  };
  return { building, shell };
}

/** Wraps MapVisits on Pompeii so opening any non-landmark house plot renders its real domus cutaway and shell. */
export function withPompeiiDomusVisits<T extends VisitSource>(
  map: CityMap,
  inner: T,
  isLandmark: (b: MapBuilding) => boolean,
): T {
  if (map.city !== "pompeii") return inner;
  const resolveBuilding = (id: string): MapBuilding | undefined => {
    const idx = mapIndex(id);
    if (idx === undefined) return undefined;
    const b = map.buildings[idx];
    return b?.partOf !== undefined ? map.buildings[b.partOf] : b;
  };
  return {
    ...inner,
    pick: inner.pick,
    title: (id: string) => {
      const b = resolveBuilding(id);
      const plan = b && !isLandmark(b) ? pompeiiHouse(b) : undefined;
      return plan ? cleanDomusTitle(inner.title(id), plan, b) : inner.title(id);
    },
    open: (id: string) => {
      const b = resolveBuilding(id);
      if (!b || isLandmark(b)) return inner.open(id);
      const plan = pompeiiHouse(b);
      if (!plan) return inner.open(id);
      return openPompeiiDomusVisit(map, b, plan, inner.title(id));
    },
  };
}
