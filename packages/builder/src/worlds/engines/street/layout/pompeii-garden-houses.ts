// Per-house garden inputs for Pompeii. The generator (ancient-garden-layout.ts) takes a court, a wealth, a use and a
// list of attested features, so each house gets its own garden. Only RENDERED_GARDEN_HOUSES draw the new gardens;
// the other specs feed the variation data dump and tests. P-LOD and Mau 1899 give plans; the notes say what else
// each input rests on.
import type { Point2 } from "../../../shared/layout/index.ts";
import { courtOpening, type HouseRoom } from "./ancient-house-plan.ts";
import type { AttestedFeature, DoorSpot, GardenInput, GardenMode, Rect, Side, Wealth } from "./ancient-garden-types.ts";
import {
  GOLDEN_CUPIDS_FEATURES, GOLDEN_CUPIDS_OSCILLA, GOLDEN_CUPIDS_PINAKES, STAIR_FORECOURT,
} from "./pompeii-garden-records.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";

export const GOLDEN_CUPIDS = "r6-i16-p7";
/** Houses whose peristyle and garden rooms draw the new gardens. Everything else keeps its base planting. */
export const RENDERED_GARDEN_HOUSES: ReadonlySet<string> = new Set([GOLDEN_CUPIDS]);

export interface GardenSpec {
  wealth: Wealth; mode: GardenMode; seed: string; features?: readonly AttestedFeature[];
  apron?: { side: Side; depth: number };
  /** Compass of the local frame. Houses with a recorded orientation set it; others use the local axes. */
  compass?: GardenInput["compass"];
  /** Doors whose lane and sightline stay clear, by the id of the room on the other side, with the width to keep. */
  axial?: Readonly<Record<string, number>>;
  note: string;
}

const LOCAL_AXES: GardenInput["compass"] = { N: [1, 0], S: [-1, 0], E: [0, -1], W: [0, 1] };
// Room tags in the Golden Cupids plan: x runs north, z runs west (rooms J and the lararium lie north, the stairs and room O west).
const GOLDEN_CUPIDS_COMPASS: GardenInput["compass"] = { N: [1, 0], S: [-1, 0], E: [0, -1], W: [0, 1] };

/** Spec by plot id, then room id or room use. */
export const GARDEN_SPECS: Readonly<Record<string, Readonly<Record<string, GardenSpec>>>> = {
  [GOLDEN_CUPIDS]: {
    f: {
      wealth: "rich", mode: "ornamental", seed: "golden-cupids-f", compass: GOLDEN_CUPIDS_COMPASS, apron: { side: "W", depth: 3 },
      features: [...GOLDEN_CUPIDS_FEATURES, ...GOLDEN_CUPIDS_OSCILLA, ...GOLDEN_CUPIDS_PINAKES],
      axial: { o: 2.4 },
      note: "Rhodian peristyle of a large domus (about 830 m2, H14 p. 234) owned by a Poppaeus. Ornamental: rich sculpture programme. "
        + "The house was under renovation in 79 (room O) and many sculptures awaited repair, so a reused garden cannot be excluded.",
    },
  },
  // Vettii: P-LOD space l, 'great peristyle', 'reconstructed fountain garden with 12 marble/bronze water jets and basins' (CC BY).
  "r6-i15-p1": {
    peristyle: {
      wealth: "rich", mode: "ornamental", seed: "vettii-peristyle",
      features: [{ id: "fountain-basin", kind: "pool", anchor: { centre: true }, size: [9, 3.2],
        provenance: { basis: "attested", source: "P-LOD space r6-i15-p1-space-l (CC BY); Mau 1899", note: "fountain garden with jets and basins; size reconstructed" } }],
      note: "Merchant house with a large peristyle garden full of statues with water jets; the planting today is a modern replant.",
    },
  },
  // Faun: First Ionic peristyle 36 and the Great Doric peristyle 40 with its nested garden 39 (P-LOD, Hoffmann and Faber 2009).
  "r6-i12-p2": {
    "36": { wealth: "rich", mode: "ornamental", seed: "faun-36", note: "First Ionic peristyle beside the tablinum; no planting record read." },
    "39": { wealth: "rich", mode: "ornamental", seed: "faun-39", note: "Open garden inside the Great Doric peristyle 40; no planting record read." },
  },
  // Ceii: small garden room h behind the tablinum (P-LOD space h), a modest dwelling.
  "r1-i6-p15": {
    h: { wealth: "modest", mode: "ornamental", seed: "ceii-h", note: "Small walled garden room of a modest atrium house; no planting record read." },
  },
};

export interface GardenSpace { room: HouseRoom; opening: Rect; kind: "peristyle" | "garden" }

/** All candidate peristyle and garden rooms with an open court (before overlap deduplication). */
export function gardenCandidates(plan: PompeiiHouse): GardenSpace[] {
  const nested = new Set<string>();
  for (const outer of plan.rooms) if (outer.use === "peristyle" && outer.holes?.length) {
    for (const r of plan.rooms) if (r !== outer && outer.holes.includes(r.ring)) nested.add(r.id);
  }
  const all: GardenSpace[] = [];
  for (const room of plan.rooms) {
    if (room.use !== "peristyle" && room.use !== "garden") continue;
    if (room.use === "peristyle" && room.holes?.length) continue;
    const opening = plan.courts[room.id] ?? courtOpening(room);
    if (opening) all.push({ room, opening, kind: room.use === "peristyle" || nested.has(room.id) ? "peristyle" : "garden" });
  }
  return all;
}

/** The planted spaces of a plan, one garden per space. A peristyle that holds a nested garden delegates to it, and a
 *  garden whose opening overlaps a larger peristyle or garden opening is dropped, so no ground is planted twice. */
export function gardenSpaces(plan: PompeiiHouse): GardenSpace[] {
  const all = gardenCandidates(plan);
  const size = ({ opening: [l, r, a, b] }: GardenSpace): number => (r - l) * (b - a);
  const kept: GardenSpace[] = [];
  for (const s of [...all].sort((p, q) => size(q) - size(p))) {
    const clash = kept.some(({ opening: o }) => Math.min(o[1], s.opening[1]) - Math.max(o[0], s.opening[0]) > 0
      && Math.min(o[3], s.opening[3]) - Math.max(o[2], s.opening[2]) > 0);
    if (!clash) kept.push(s);
  }
  return all.filter((s) => kept.includes(s));
}

function specFor(plan: PompeiiHouse, space: GardenSpace): GardenSpec {
  const bySpace = GARDEN_SPECS[plan.id];
  const found = bySpace?.[space.room.id] ?? bySpace?.[space.room.use];
  if (found) return found;
  const m2 = (space.opening[1] - space.opening[0]) * (space.opening[3] - space.opening[2]);
  return {
    wealth: m2 > 120 ? "rich" : m2 > 40 ? "comfortable" : "modest", mode: "ornamental", seed: plan.id + "/" + space.room.id,
    note: "No garden record read for this house: wealth follows the court size, ornamental by default.",
  };
}

export function gardenInput(plan: PompeiiHouse, space: GardenSpace): GardenInput {
  const spec = specFor(plan, space), id = space.room.id;
  const doors: DoorSpot[] = plan.doors.filter(([a, b]) => a === id || b === id).map(([a, b, x, z, w]) => {
    const other = a === id ? b : a;
    return { id: other, at: [x, z] as Point2, width: spec.axial?.[other] ?? w };
  });
  return {
    id: plan.id + "/" + id, kind: space.kind, court: space.opening, ring: space.room.ring, wealth: spec.wealth, mode: spec.mode,
    compass: spec.compass ?? LOCAL_AXES, doors, features: [...(spec.features ?? [])], seed: spec.seed,
    ...(spec.apron && { apron: { ...spec.apron, provenance: STAIR_FORECOURT } }),
  };
}
