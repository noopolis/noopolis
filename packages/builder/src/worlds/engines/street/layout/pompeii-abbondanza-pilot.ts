// Source-backed Via dell'Abbondanza pilot details: Casa dei Ceii (I.6.15, r1-i6-p15) First Style drafted-ashlar
// street facade and room-by-room plaster/floor bindings for Casa dei Ceii and Thermopolium of Vetutius Placidus (I.8.8-9).
// Sources: P-LOD space.ttl (CC BY), Mau 1899 (PD), Michel 1990 / Ellis 2004 (archaeological facts only).
import type { CitySolids, Point2 } from "../../../shared/layout/index.ts";
import type { HousePlan } from "./ancient-house-plan.ts";
import { paintHouseSolids, type LocalToWorld } from "./ancient-paintings-house.ts";
import type {
  FloorPaintingBinding, FloorPaintingKind, PaintingQuad, PompeianStyle, RoomPaintingMapping, WallPaintingBinding,
} from "./ancient-paintings-types.ts";
import { projectOnSegment } from "./city-map-plane.ts";

interface PilotRoomSpec {
  readonly plotId: string;
  readonly address: string;
  readonly code: string;
  readonly fn: string;
  readonly wall: PompeianStyle;
  readonly floor: FloorPaintingKind;
  readonly status: "excavated" | "reconstructed";
  readonly source: string;
  readonly notes: string;
}

const CEII_PLOT = "r1-i6-p15";
const CEII_ADDR = "I.6.15";
const CEII_SRC = "P-LOD space.ttl (CC BY); Mau 1899 (PD); Michel 1990 (facts)";

const PLACIDUS_PLOT = "r1-i8-p9";
const PLACIDUS_ADDR = "I.8.8-9";
const PLACIDUS_SRC = "P-LOD space.ttl (CC BY); Mau 1899 (PD); Ellis 2004 (facts)";

const CEII_SPECS: readonly PilotRoomSpec[] = [
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "a", fn: "fauces", wall: "neutral-dado", floor: "cocciopesto", status: "excavated", source: CEII_SRC, notes: "Entrance fauces: red-ochre dado with white lime plaster and cocciopesto floor." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "b", fn: "atrium_tetrastylum", wall: "third-red", floor: "cocciopesto", status: "excavated", source: CEII_SRC, notes: "Tetrastyle atrium: Third Style red/black zones and lavapesta/cocciopesto floor." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "c", fn: "cubiculum_west", wall: "third-black", floor: "mosaic-bw", status: "reconstructed", source: CEII_SRC, notes: "West cubiculum off atrium: Third Style dark panels and geometric mosaic." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "d", fn: "tablinum", wall: "third-black", floor: "mosaic-bw", status: "excavated", source: CEII_SRC, notes: "Axial tablinum: Third Style black/red panels and black-and-white mosaic." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "e", fn: "triclinium", wall: "fourth-red-yellow", floor: "mosaic-bw", status: "excavated", source: CEII_SRC, notes: "Triclinium / oecus: Fourth Style red/yellow panels and geometric mosaic." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "f", fn: "cubiculum_rear", wall: "fourth-yellow-white", floor: "cocciopesto", status: "reconstructed", source: CEII_SRC, notes: "Rear cubiculum: yellow/white plaster and cocciopesto floor." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "i", fn: "culina", wall: "neutral-dado", floor: "cocciopesto", status: "excavated", source: CEII_SRC, notes: "Service kitchen: plain lime plaster with red dado and cocciopesto." },
  { plotId: CEII_PLOT, address: CEII_ADDR, code: "l", fn: "cubiculum_garden", wall: "fourth-yellow-white", floor: "cocciopesto", status: "reconstructed", source: CEII_SRC, notes: "Garden-side room: yellow/white Fourth Style plaster and cocciopesto." },
];

const PLACIDUS_SPECS: readonly PilotRoomSpec[] = [
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "1", fn: "thermopolium_bar", wall: "fourth-red-yellow", floor: "cocciopesto", status: "excavated", source: PLACIDUS_SRC, notes: "Front bar with 12-dolia U-counter and lararium: Fourth Style red/ochre plaster and cocciopesto." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "2", fn: "back_dining", wall: "neutral-dado", floor: "cocciopesto", status: "excavated", source: PLACIDUS_SRC, notes: "Rear tavern dining room: waterproof red-ochre dado and cocciopesto." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "3", fn: "formal_triclinium", wall: "fourth-red-yellow", floor: "mosaic-bw", status: "excavated", source: PLACIDUS_SRC, notes: "Formal triclinium behind bar: Fourth Style red/yellow panels and geometric mosaic." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "4", fn: "central_hall", wall: "fourth-yellow-white", floor: "cocciopesto", status: "reconstructed", source: PLACIDUS_SRC, notes: "Central hall: Fourth Style yellow/white plaster and cocciopesto." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "5", fn: "culina", wall: "neutral-dado", floor: "cocciopesto", status: "excavated", source: PLACIDUS_SRC, notes: "Service kitchen: plain lime plaster with red dado and cocciopesto." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "6", fn: "cubiculum_north", wall: "fourth-yellow-white", floor: "cocciopesto", status: "reconstructed", source: PLACIDUS_SRC, notes: "Domestic cubiculum: yellow/white plaster and cocciopesto." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "8", fn: "cubiculum_south", wall: "fourth-yellow-white", floor: "cocciopesto", status: "reconstructed", source: PLACIDUS_SRC, notes: "Domestic cubiculum: yellow/white plaster and cocciopesto." },
  { plotId: PLACIDUS_PLOT, address: PLACIDUS_ADDR, code: "10", fn: "rear_triclinium", wall: "fourth-red-yellow", floor: "mosaic-bw", status: "excavated", source: PLACIDUS_SRC, notes: "Rear triclinium overlooking viridarium: Fourth Style red/yellow panels and mosaic." },
];

export const ABBONDANZA_PILOT_SPECS: readonly PilotRoomSpec[] = [...CEII_SPECS, ...PLACIDUS_SPECS];

export const ABBONDANZA_PILOT_ROOM_MAPPINGS: readonly RoomPaintingMapping[] = ABBONDANZA_PILOT_SPECS.map((s) => ({
  plotId: s.plotId,
  address: s.address,
  roomCode: s.code,
  plodSpaceId: `urn:p-lod:id:${s.plotId}-space-${s.code}`,
  roomFunction: s.fn,
  wallStyle: s.wall,
  floorKind: s.floor,
  surfaceIds: [`${s.plotId}/${s.code}/floor`],
  status: s.status,
  source: s.source,
  notes: s.notes,
}));

/** Binds Casa dei Ceii or Vetutius Placidus room walls and floors directly onto their real housekit solids. */
export function paintAbbondanzaPilotHouse(
  solids: CitySolids,
  plotId: "r1-i6-p15" | "r1-i8-p9",
  buildingIndex: number,
  excludedAddresses: ReadonlySet<string>,
  toWorld: LocalToWorld,
): PaintingQuad[] {
  const specs = plotId === CEII_PLOT ? CEII_SPECS : PLACIDUS_SPECS;
  const walls: WallPaintingBinding[] = [];
  const floors: FloorPaintingBinding[] = [];
  for (const s of specs) {
    floors.push({
      surfaceId: `${s.plotId}/${s.code}/floor`,
      roomCode: s.code,
      address: s.address,
      kind: s.floor,
      status: s.status,
      source: s.source,
      notes: s.notes,
    });
    if (s.wall === "neutral-dado") continue;
    const prefix = `${s.plotId}/${s.code}/wall/`;
    for (const ownerId of solids.owners.keys()) {
      if (!ownerId.startsWith(prefix)) continue;
      walls.push({
        surfaceId: ownerId,
        roomCode: s.code,
        address: s.address,
        style: s.wall,
        status: s.status,
        source: s.source,
        notes: s.notes,
      });
    }
  }
  return paintHouseSolids(solids, walls, floors, buildingIndex, excludedAddresses, toWorld, "room");
}

/**
 * Draws the attested First Style white drafted-ashlar stucco street facade of Casa dei Ceii (I.6.15, r1-i6-p15):
 * red-ochre lower dado, horizontal stucco stringcourse, coursed drafted white-stucco ashlar blocks, upper cornice,
 * and twin fluted white pilasters flanking the street portal (Mau 1899; Michel 1990).
 */
export function drawCeiiFirstStyleFacade(m: CitySolids, plan: HousePlan, height: number): void {
  const streetDoor = plan.doors.find(([from]) => from === "street");
  if (!streetDoor || plan.plot.length < 3) return;
  const [, , dx, dz, doorW] = streetDoor;
  let bestDist = Infinity, bestAt: Point2 = plan.plot[0]!, bestNormal: Point2 = [0, 1];
  for (let i = 0; i < plan.plot.length; i++) {
    const p0 = plan.plot[i]!, p1 = plan.plot[(i + 1) % plan.plot.length]!;
    const hit = projectOnSegment([dx, dz], p0, p1);
    if (hit.distance >= bestDist) continue;
    const edgeLen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
    bestDist = hit.distance; bestAt = hit.at;
    bestNormal = [(p1[1] - p0[1]) / edgeLen, -(p1[0] - p0[0]) / edgeLen];
  }
  const [nx, nz] = bestNormal;
  const yaw = Math.atan2(nx, -nz);
  // Tangent along the street front (perpendicular to outward normal).
  const tx = -nz, tz = nx;
  const frontPlane = bestAt[0] * nx + bestAt[1] * nz;
  const doorU = bestAt[0] * tx + bestAt[1] * tz;
  const doorHalf = doorW * 0.5 + 0.34;

  // Collect the continuous front facade span across all coplanar street-facing edges of plan.plot.
  let minU = Infinity, maxU = -Infinity;
  for (let i = 0; i < plan.plot.length; i++) {
    const p0 = plan.plot[i]!, p1 = plan.plot[(i + 1) % plan.plot.length]!;
    const elen = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    if (elen < 0.25) continue;
    const enx = (p1[1] - p0[1]) / elen, enz = -(p1[0] - p0[0]) / elen;
    if (enx * nx + enz * nz < 0.85) continue;
    const planeDist = Math.abs(((p0[0] + p1[0]) * 0.5) * nx + ((p0[1] + p1[1]) * 0.5) * nz - frontPlane);
    if (planeDist > 1.2) continue;
    for (const pt of [p0, p1]) {
      const u = pt[0] * tx + pt[1] * tz;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }
  }
  const len = maxU - minU;
  if (!Number.isFinite(len) || len < 2.2) return;

  const at = (u: number, out: number): Point2 => [tx * u + nx * (frontPlane + out), tz * u + nz * (frontPlane + out)];
  const box = (u: number, y: number, out: number, w: number, h: number, d: number, paint: string): void => {
    const [px, pz] = at(u, out);
    m.box(px, y, pz, w, h, d, paint, yaw);
  };

  m.tag(`${plan.id}/facade/first-style`);
  const stucco = "#eee1c6", draft = "#e8d2ac", cornice = "#f4e3bf";

  // Twin white stuccoed pilasters flanking the tall timber street portal.
  for (const side of [-1, 1]) {
    const pu = doorU + side * (doorHalf + 0.12);
    if (pu < minU + 0.25 || pu > maxU - 0.25) continue;
    box(pu, 0.05, 0.045, 0.34, 0.16, 0.09, cornice);
    box(pu, 0.21, 0.04, 0.28, 2.58, 0.075, stucco);
    box(pu, 2.79, 0.055, 0.38, 0.16, 0.11, cornice);
  }

  // Moulded stucco stringcourse above the red-ochre dado (0.90 m) and upper entablature cornice.
  for (const [u0, u1] of [[minU + 0.12, Math.max(minU + 0.12, doorU - doorHalf)], [Math.min(maxU - 0.12, doorU + doorHalf), maxU - 0.12]] as const) {
    const span = u1 - u0;
    if (span < 0.4) continue;
    box((u0 + u1) * 0.5, 0.89, 0.032, span, 0.09, 0.064, cornice);
  }
  box((minU + maxU) * 0.5, Math.max(3.1, height - 0.18), 0.06, len - 0.12, 0.16, 0.12, cornice);

  // Coursed First Style drafted white-stucco ashlar blocks (opus quadratum imitation) across upper facade.
  const courses = 5;
  const yStart = 1.04, yEnd = Math.max(3.0, height - 0.24), stepY = (yEnd - yStart) / courses;
  for (let row = 0; row < courses; row++) {
    const y = yStart + row * stepY;
    const blockH = stepY - 0.045;
    const offset = (row % 2) * 0.58;
    for (let u = minU + 0.2 + offset; u + 0.75 < maxU - 0.15; u += 1.16) {
      const w = Math.min(1.08, maxU - 0.15 - u);
      const cu = u + w * 0.5;
      // Clear the street doorway and its flanking pilasters on lower courses.
      if (y < 2.95 && cu + w * 0.5 > doorU - doorHalf - 0.28 && cu - w * 0.5 < doorU + doorHalf + 0.28) continue;
      box(cu, y, 0.028, w, blockH, 0.046, row % 2 === 0 ? stucco : draft);
    }
  }
}
