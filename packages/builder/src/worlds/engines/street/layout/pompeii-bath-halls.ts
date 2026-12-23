// Draws a bath from a list of excavated rooms: floor, full-height walls with doorways, vault haunches or a dome,
// fittings and a label for each room. The room outlines are P-LOD survey polygons; see pompeii-bath-plod-spaces.ts.
import type { CitySolids, FloorFixtures, Material } from "../../../shared/layout/index.ts";
import {
  WallBook, drawHallWalls, drawVaultHaunches, findDoor, orientedRect, ringCentroid, ringOf, ringAreaM2,
  type Door, type OrientedRect, type Ring,
} from "./pompeii-bath-hall-kit.ts";
import type { SpaceRings } from "./pompeii-bath-plod-spaces.ts";
import type { WorkBridge } from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

export interface HallSpec {
  readonly id: string;
  readonly label?: string;
  readonly floor: Material;
  readonly heightM: number;
  readonly upper: Material;
  readonly dado: Material;
  readonly vault?: "barrel" | "dome";
  readonly fit?: (br: WorkBridge, m: CitySolids, r: OrientedRect, ring: Ring, doors?: readonly Door[]) => void;
  /** Hall left unroofed and unplastered (the unfinished Central Baths). */
  readonly bare?: boolean;
}

export interface HallJob {
  readonly spaces: SpaceRings;
  readonly halls: readonly HallSpec[];
  /** Pairs of room ids joined by a doorway, with an optional width in metres. */
  readonly doors: readonly (readonly [string, string, number?])[];
  /** Doorways given by place, where two outlines meet at a corner or a room opens on the street: rooms, x, z, metres. */
  readonly openings?: readonly (readonly [string, string | undefined, number, number, number])[];
  readonly thickM?: number;
}

/** Doorways found between the listed pairs (a pair whose outlines do not face each other has no door). */
export function hallDoors(job: HallJob, ringFor: (id: string) => Ring): Map<string, Door[]> {
  const out = new Map<string, Door[]>();
  const add = (door: Door, ids: readonly (string | undefined)[]): void => { for (const id of ids) if (id) out.set(id, [...(out.get(id) ?? []), door]); };
  for (const [a, b, w] of job.doors) {
    const door = findDoor(ringFor(a), ringFor(b), w ?? 1.7);
    if (door) add(door, [a, b]);
  }
  for (const [a, b, x, z, widthM] of job.openings ?? []) add({ at: [x, z], widthM }, [a, b]);
  return out;
}

export function drawHalls(
  br: WorkBridge, m: CitySolids, labels: FloorFixtures["labels"], job: HallJob,
): { rings: Map<string, Ring>; doorCount: number; wallBoxes: number } {
  const rings = new Map(job.halls.map((h) => [h.id, ringOf(job.spaces, h.id)]));
  const doors = hallDoors(job, (id) => rings.get(id) ?? ringOf(job.spaces, id));
  const book = new WallBook();
  let wallBoxes = 0;
  for (const h of job.halls) {
    const ring = rings.get(h.id)!;
    br.pave(m, ring, h.floor, 0.03, 0.97);
    wallBoxes += drawHallWalls(br, m, ring, { heightM: h.heightM, thickM: job.thickM ?? 0.5, upper: h.upper, dado: h.dado, dadoM: h.bare ? 0 : 1.0 }, doors.get(h.id) ?? [], book);
    const rect = orientedRect(ring);
    if (h.vault === "barrel") drawVaultHaunches(br, m, rect, h.heightM - 1.75, h.upper);
    if (h.vault === "dome") {
      const rad = Math.sqrt(ringAreaM2(ring) / Math.PI), y = h.heightM;
      br.lathe(m, rect.cx, rect.cz, [[rad + 0.25, y], [rad * 0.93, y + 0.55], [rad * 0.78, y + 1.05], [rad * 0.6, y + 1.45]], 20, h.upper);
    }
    h.fit?.(br, m, rect, ring, doors.get(h.id));
    if (h.label) labels.push({ name: h.label, at: br.pt(ringCentroid(ring), 1.25) });
  }
  return { rings, doorCount: [...doors.values()].reduce((s, d) => s + d.length, 0) / 2, wallBoxes };
}

export const HALL = {
  white: C.plaster,
  red: C.pompeianRed,
  yellow: C.ochre,
  stone: C.travertine,
  brick: C.brick,
  brickDark: C.brickDark,
} as const;
