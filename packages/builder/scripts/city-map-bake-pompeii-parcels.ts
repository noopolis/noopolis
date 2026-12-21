// Parcels that P-LOD records with spaces but no property polygon, plus the Mensa Ponderaria recess carved from the
// Temple of Apollo. Every parcel here is appended at the END of the building list, so no existing building index moves.
import { CITY_UNIT } from "@noopolis/model";
import { orientRing, subtractPolygon } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import type { BuildingUse, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { pointInRing, ringArea } from "../src/worlds/shared/layout/footprint-geometry.ts";
import { simplifyRing, type BakedBuilding, type P, type PbmpEntity } from "./city-map-bake-pompeii-data.ts";
import { makeRingEntry, type RingEntry } from "./city-map-bake-pompeii-geo.ts";

type Projector = { project(lat: number, lon: number): P };

export interface SpaceOnlyParcel {
  readonly id: string;
  readonly use: BuildingUse;
  readonly roof: RoofShape;
  readonly heightDm: number;
  readonly padM: number;
  readonly desc: string;
}

/** P-LOD properties that hold surveyed spaces but carry no property polygon: the footprint is the hull of the rooms. */
export const POMPEII_SPACE_ONLY_PARCELS: readonly SpaceOnlyParcel[] = [
  { id: "r7-i4-p4", use: "shop", roof: "gabled", heightDm: 42, padM: 0.32, desc: "Entertainment Buildings" },
];

export interface DeferredParcel {
  readonly id: string;
  readonly building: BakedBuilding;
  readonly landmark?: string;
}

function convexHull(points: readonly P[]): P[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: P, a: P, b: P): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P[] = [];
  for (const p of pts.slice().reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Offsets a counter-clockwise convex ring outward by `pad` (each edge moves out, corners are the new intersections). */
function offsetConvex(ring: readonly P[], pad: number): P[] {
  const n = ring.length;
  const lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
    return { px: a[0] + nx * pad, pz: a[1] + nz * pad, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len };
  });
  return lines.map((l2, i) => {
    const l1 = lines[(i + n - 1) % n]!;
    const det = l1.dx * l2.dz - l1.dz * l2.dx;
    if (Math.abs(det) < 1e-6) return [l2.px, l2.pz] as P;
    const t = ((l2.px - l1.px) * l2.dz - (l2.pz - l1.pz) * l2.dx) / det;
    return [l1.px + l1.dx * t, l1.pz + l1.dz * t] as P;
  });
}

/** Footprint of a space-only parcel: hull of its rooms, padded by the wall thickness, less any parcel already there. */
export function spaceOnlyFootprint(
  rooms: readonly (readonly P[])[], padM: number, neighbours: readonly RingEntry[],
): P[] {
  let ring = offsetConvex(convexHull(rooms.flat()), padM / CITY_UNIT);
  for (const n of neighbours) {
    if (footprintOverlap([ring], [n.ring]) <= 1e-6) continue;
    const { pieces } = subtractPolygon(orientRing(ring, true), orientRing(n.ring, true));
    const biggest = pieces.sort((a, c) => ringArea(c) - ringArea(a))[0];
    if (biggest && ringArea(biggest) > ringArea(ring) * 0.5) ring = biggest;
  }
  return simplifyRing(ring, 0.04);
}

export function parcelRoomRings(spaces: readonly PbmpEntity[], id: string, proj: Projector): P[][] {
  return spaces
    .filter((s) => s.id.startsWith(id + "-space-") && !/via-|vicolo-/i.test(s.id))
    .map((s) => s.ring.map(([lon, lat]) => proj.project(lat, lon)));
}

/** Carves the attested Mensa Ponderaria recess (r7-i7-p31-space-1) from Temple of Apollo; returns its own parcel. */
function carveMensaPonderariaParcel(
  spaces: readonly PbmpEntity[],
  proj: Projector,
  buildings: readonly BakedBuilding[],
  rings: { parcel: RingEntry[]; solid: RingEntry[]; protect: RingEntry[] },
): DeferredParcel | undefined {
  const space = spaces.find((s) => s.id === "r7-i7-p31-space-1");
  if (!space) return undefined;
  const ring = simplifyRing(space.ring.map(([lon, lat]) => proj.project(lat, lon)), 0.04);
  if (ring.length < 3) return undefined;
  const apollo = buildings.find((b) => b.name === "Temple of Apollo");
  if (apollo) {
    const { pieces } = subtractPolygon(orientRing(apollo.rings[0]!, true), orientRing(ring, true));
    const carved = pieces.sort((a, c) => ringArea(c) - ringArea(a))[0];
    if (carved && ringArea(carved) > ringArea(apollo.rings[0]!) * 0.9) {
      const next = simplifyRing(carved, 0.04);
      apollo.rings = [next];
      const nextEntry = makeRingEntry(next);
      for (const arr of [rings.parcel, rings.solid, rings.protect]) {
        const i = arr.findIndex((e) => footprintOverlap([e.ring], [next]) > ringArea(next) * 0.9);
        if (i >= 0) arr[i] = nextEntry;
      }
    }
  }
  const entry = makeRingEntry(ring);
  rings.parcel.push(entry);
  rings.solid.push(entry);
  rings.protect.push(entry);
  return {
    id: "r7-i7-p31", landmark: "Mensa Ponderaria",
    building: { rings: [ring], use: "civic", roof: "flat", heightDm: 50, baseDm: 0, year: 79, name: "Mensa Ponderaria" },
  };
}

/** Mensa Ponderaria and every space-only parcel, registered now with the street and wall filters, appended later. */
export function emitDeferredParcels(
  spaces: readonly PbmpEntity[], proj: Projector, buildings: readonly BakedBuilding[],
  rings: { parcel: RingEntry[]; solid: RingEntry[]; protect: RingEntry[] },
): DeferredParcel[] {
  const mensa = carveMensaPonderariaParcel(spaces, proj, buildings, rings);
  return [...(mensa ? [mensa] : []), ...emitSpaceOnlyParcels(spaces, proj, rings)];
}

/** Footprints for every space-only parcel, registered with the street and wall filters like any other parcel. */
function emitSpaceOnlyParcels(
  spaces: readonly PbmpEntity[],
  proj: Projector,
  rings: { parcel: RingEntry[]; solid: RingEntry[]; protect: RingEntry[] },
): DeferredParcel[] {
  const out: DeferredParcel[] = [];
  for (const spec of POMPEII_SPACE_ONLY_PARCELS) {
    const rooms = parcelRoomRings(spaces, spec.id, proj);
    if (!rooms.length) continue;
    const ring = spaceOnlyFootprint(rooms, spec.padM, rings.solid);
    if (ring.length < 3) continue;
    const entry = makeRingEntry(ring);
    rings.parcel.push(entry);
    rings.solid.push(entry);
    rings.protect.push(entry);
    out.push({ id: spec.id, building: { rings: [ring], use: spec.use, roof: spec.roof, heightDm: spec.heightDm, baseDm: 0, year: 79 } });
  }
  return out;
}

/** Appends the deferred parcels after every other building so earlier building indexes keep their value. */
export function appendDeferredParcels(
  deferred: readonly DeferredParcel[],
  buildings: BakedBuilding[],
  propIdsByIndex: Map<number, string>,
  pushBox: (ring: readonly P[]) => void,
  recordLandmark: (name: string, ring: readonly P[]) => void,
): void {
  for (const d of deferred) {
    propIdsByIndex.set(buildings.length, d.id);
    buildings.push(d.building);
    pushBox(d.building.rings[0]!);
    if (d.landmark) recordLandmark(d.landmark, d.building.rings[0]!);
  }
}

/** Entities the houses bake treats like P-LOD properties: the baked building holding the parcel's rooms supplies its ring. */
export function spaceOnlyEntities(
  spaces: readonly PbmpEntity[],
  proj: Projector & { unproject(x: number, z: number): [number, number] },
  buildings: readonly { rings: readonly (readonly P[])[]; hidden?: boolean; outline?: boolean }[],
): PbmpEntity[] {
  const out: PbmpEntity[] = [];
  for (const spec of POMPEII_SPACE_ONLY_PARCELS) {
    const rooms = parcelRoomRings(spaces, spec.id, proj);
    const votes = new Map<(typeof buildings)[number], number>();
    for (const room of rooms) {
      const c: P = [room.reduce((s, p) => s + p[0], 0) / room.length, room.reduce((s, p) => s + p[1], 0) / room.length];
      const host = buildings.find((b) => !b.hidden && !b.outline && pointInRing(c, b.rings[0]! as P[]));
      if (host) votes.set(host, (votes.get(host) ?? 0) + 1);
    }
    const host = [...votes.entries()].sort((a, c) => c[1] - a[1])[0]?.[0];
    if (!host) continue;
    const ring = host.rings[0]!.map(([x, z]): [number, number] => {
      const [lat, lon] = proj.unproject(x, z);
      return [lon, lat];
    });
    out.push({
      id: spec.id, label: "Property " + spec.id, desc: spec.desc, title: "", within: "",
      areaSqm: Math.abs(ringArea(host.rings[0]! as P[])) * CITY_UNIT ** 2, components: [ring], ring,
    });
  }
  return out;
}
