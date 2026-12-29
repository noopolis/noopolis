// A dome in the round over a part of a surveyed building: from the part's own footprint at its eave to a true circle
// a little higher, up to its crown, in facets too small to read as edges.
import { orientedBox, type Point2 } from "../../../shared/layout/index.ts";
import { RoofCover, type RoofCoverId } from "../../../shared/three/index.ts";
import { wallLight, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import type { Laid } from "./city-roof-covers.ts";
import type { TowerLevel } from "../layout/city-map-buildings.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { drawTowerTop } from "./city-tower-top.ts";

export { TOWER_STONE } from "./city-tower-top.ts";

/** A dome over (x, z): the footprint it springs from, its eave and rise; or the stages of a tower's top in its place. */
export interface Dome { x: number; z: number; ring: readonly Point2[]; eave: number; rise: number; tower?: readonly TowerLevel[] }

// Facets round a dome and up it.
const ROUND = 48, UP = 12;

/** The dome over a footprint: as tall as it is wide to either side, within its building's upper part. */
export function domeOf(ring: readonly Point2[], top: number, floor: number, tower?: readonly TowerLevel[]): Dome {
  if (tower?.length) {
    const { u, v, lo, hi } = orientedBox(ring), a = (lo[0] + hi[0]) / 2, b = (lo[1] + hi[1]) / 2, eave = GROUND_Y + tower[0]!.height;
    return { x: a * u[0] + b * v[0], z: a * u[1] + b * v[1], ring, eave, rise: top - eave, tower };
  }
  let [x, z] = [0, 0];
  for (const p of ring) [x, z] = [x + p[0] / ring.length, z + p[1] / ring.length];
  const reach = ring.reduce((sum, p) => sum + Math.hypot(p[0] - x, p[1] - z), 0) / ring.length;
  const rise = Math.min((top - floor) * 0.7, reach * 1.1);
  return { x, z, ring, eave: top - rise, rise };
}

// How far the footprint reaches from the dome's middle in one direction.
function reachAt({ x, z, ring }: Dome, dx: number, dz: number): number {
  let far = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!, ex = b[0] - a[0], ez = b[1] - a[1], det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) return;
    const t = ((a[0] - x) * ez - (a[1] - z) * ex) / det, u = ((a[0] - x) * dz - (a[1] - z) * dx) / det;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) far = Math.max(far, t);
  });
  return far;
}

export function drawDome(sink: BackdropSink, dome: Dome, { color, cover }: Laid): void {
  if (dome.tower) return drawTowerTop(sink, dome.x, dome.z, orientedBox(dome.ring).u, dome.tower);
  const { x, z, eave, rise } = dome, spokes: { dx: number; dz: number; reach: number }[] = [];
  for (let i = 0; i < ROUND; i++) {
    const turn = i / ROUND * 2 * Math.PI, dx = Math.cos(turn), dz = Math.sin(turn);
    spokes.push({ dx, dz, reach: reachAt(dome, dx, dz) });
  }
  const round = Math.min(...spokes.map((s) => s.reach));
  const at = (i: number, k: number): Point3 => {
    const { dx, dz, reach } = spokes[i % ROUND]!, t = k / UP * Math.PI / 2, own = Math.max(0, 1 - k / 2);
    const r = (round + (reach - round) * own) * Math.cos(t);
    return [x + dx * r, eave + rise * Math.sin(t), z + dz * r];
  };
  const light = (i: number, k: number): number => {
    const { dx, dz } = spokes[i % ROUND]!, up = Math.sin(k / UP * Math.PI / 2);
    return up + (1 - up) * wallLight(dx, dz);
  };
  // The courses run up the dome facet by facet; a standing seam or a slate reads the same all round.
  const lay = (i: number, k: number): { cover: RoofCoverId; gx: number; gz: number } => {
    const { dx, dz } = spokes[i]!, steep = rise / Math.max(0.1, round) / Math.max(0.12, Math.tan((k + 0.5) / UP * Math.PI / 2));
    return { cover: cover === RoofCover.bitumen ? RoofCover.zinc : cover, gx: -dx * steep, gz: -dz * steep };
  };
  for (let i = 0; i < ROUND; i++) for (let k = 0; k < UP; k++) {
    const laid = lay(i, k), corners = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]] as const;
    for (const three of k + 1 < UP ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 2]]) for (const c of three) {
      const [a, b] = corners[c]!;
      sink.vertex(...at(a, b), color, light(a, b), laid);
    }
  }
}
