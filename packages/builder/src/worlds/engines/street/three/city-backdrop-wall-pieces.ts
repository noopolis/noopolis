// A backdrop building's wall pieces: each quad with its facade coordinates, the walls its real roof's raised pieces
// stand on, and the plots a large building's real roof splits it into (one per roof piece).
import { facadeWall, type FacadeWall } from "./city-backdrop-facades.ts";
import type { RealRoofSide } from "./city-backdrop-real-roofs.ts";
import { heightAt, type Shell as RoofLineShell } from "./city-backdrop-roof-line.ts";
import { hashOf, wallLight, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { pieceOver, type RoofModel } from "../layout/city-map-roof-model.ts";
import { shaderHeight, type FrontGrid } from "../layout/surveyed-fronts.ts";
import { inFootprint, type AncientFinish, type Point2 } from "../../../shared/layout/index.ts";
import type { FacadeStyleId } from "../../../shared/three/index.ts";

/** What of a backdrop building's shell its walls are drawn from. */
export interface WallShell extends RoofLineShell {
  building: { index: number; rings: readonly (readonly Point2[])[] };
  wall: Rgb; floor: number; band: number; seed: number; style: FacadeStyleId; area: number; plots?: (seed: number) => Rgb; front?: number; stucco?: number; pane?: number; grid?: FrontGrid | undefined; wallFinish?: AncientFinish;
}

// The ground storey's height in units and how dark a wall's foot is; PLOT_PROBE is how far in from a wall the roof
// piece over it is read.
export const STOREY = 1.25;
const FOOT_SHADE = 0.72, PLOT_PROBE = 0.3;

// The footprint edge a wall piece lies on (from its corner `a`), its window layout and its light.
export interface Face { a: Point2; wall: FacadeWall; shade: number; roof?: readonly [number, number]; color: Rgb }

/** Whether a restored photo front owns edge `i` of a ring of `count`: the front itself, and a `cheek` right beside it. */
export const ownedByPhoto = (edges: ReadonlySet<number> | undefined, i: number, count: number, cheek = true): boolean =>
  !!edges && (edges.has(i) || (cheek && (edges.has((i + count - 1) % count) || edges.has((i + 1) % count))));

// A wall quad from (lo, hi) at p to (lo, hi) at r, with its facade coordinates: along the edge in bays, height
// above the floor, and the roof line over the spot. Its foot darkens toward the ground storey, a shade that costs
// no extra vertices.
export function piece(sink: FacadeSink, shell: WallShell, { a, wall, shade, roof, color }: Face, p: Point2, r: Point2, loP: number, loR: number, hiP: number,
  hiR: number): void {
  if (hiP - loP < 1e-4 && hiR - loR < 1e-4) return;
  // A party wall spans the positive difference between two straight roof lines. Where
  // they cross, the exposed triangle ends there, not at the taller neighbour's far corner.
  const dp = hiP - loP, dr = hiR - loR;
  if (dp < 0 || dr < 0) {
    const t = dp / (dp - dr), h = hiP + t * (hiR - hiP);
    const at: Point2 = [p[0] + t * (r[0] - p[0]), p[1] + t * (r[1] - p[1])];
    if (dp < 0) { p = at; loP = hiP = h; }
    else { r = at; loR = hiR = h; }
    if (roof) roof = [hiP, hiR];
  }
  // The ground floor of a measured front is a piece of its own: its windows have another scale than those above.
  const first = shell.grid && shell.floor + shell.grid.ground;
  if (first !== undefined && Math.min(loP, loR) < first - 1e-3 && Math.max(hiP, hiR) > first + 1e-3) {
    const face: Face = { a, wall, shade, roof: roof ?? [heightAt(shell, p[0], p[1]), heightAt(shell, r[0], r[1])], color };
    piece(sink, shell, face, p, r, loP, loR, Math.min(hiP, first), Math.min(hiR, first));
    return piece(sink, shell, face, p, r, Math.max(loP, first), Math.max(loR, first), hiP, hiR);
  }
  const low = first !== undefined && Math.max(hiP, hiR) <= first + 1e-3;
  const foot = (y: number): number => shade * (y < shell.band ? FOOT_SHADE : 1);
  const vertex = (q: Point2, y: number, light: number, roof: number): void =>
    sink.vertex(q[0], y, q[1], color, light, Math.hypot(q[0] - a[0], q[1] - a[1]) / wall.bay, shaderHeight(shell.grid, y - shell.floor, low),
      shaderHeight(shell.grid, roof - shell.floor), wall.code, shell.wallFinish ?? shell.stucco ?? shell.pane);
  // A real roof's run brings its own roof line.
  const [roofP, roofR] = roof ?? [heightAt(shell, p[0], p[1]), heightAt(shell, r[0], r[1])];
  // A tapered panel has just one triangle. Test its area at the buffer's precision.
  const length = Math.hypot(Math.fround(r[0]) - Math.fround(p[0]), Math.fround(r[1]) - Math.fround(p[1]));
  if ((Math.fround(hiR) - Math.fround(loR)) * length > 1e-8) {
    vertex(p, loP, foot(loP), roofP);
    vertex(r, loR, foot(loR), roofR);
    vertex(r, hiR, shade, roofR);
  }
  if ((Math.fround(hiP) - Math.fround(loP)) * length > 1e-8) {
    vertex(p, loP, foot(loP), roofP);
    vertex(r, hiR, shade, roofR);
    vertex(p, hiP, shade, roofP);
  }
}

/** Whether a surveyed house's wall stands so far over a neighbour's roof (a tower over its podium, a house over a shop
 *  or a shed at its foot) that it keeps its windows there. Over a higher neighbour it is a bare party wall. */
export const overLow = (shell: WallShell, neighbour: number, own: number): boolean =>
  !!shell.model?.pieces[0]?.paint && neighbour - shell.floor < 0.4 * (own - shell.floor);

// The plot (a seed) of the roof piece over a wall from p to r, read just inside the footprint.
export function plotOf({ model, plots, seed, building }: WallShell, p: Point2, r: Point2): number {
  if (!model || !plots) return seed;
  const dx = r[0] - p[0], dz = r[1] - p[1], length = Math.hypot(dx, dz) || 1, mx = (p[0] + r[0]) / 2, mz = (p[1] + r[1]) / 2;
  const nx = -dz / length * PLOT_PROBE, nz = dx / length * PLOT_PROBE;
  const [x, z] = inFootprint([mx + nx, mz + nz], building.rings) ? [mx + nx, mz + nz] : [mx - nx, mz - nz];
  const i = pieceOver(model, x, z);
  return i < 0 ? seed : hashOf(seed + i + 1);
}

/**
 * A roof piece's side that stands a storey or more over the roof beside it (a wing over a courtyard's low roof, a
 * plot over its lower neighbour) as a wall of the piece's plot, with its windows. Lower sides (a dormer's cheeks) it
 * leaves to the plain roof side, and says so.
 */
export function raisedSide(facades: FacadeSink, shell: WallShell, model: RoofModel): RealRoofSide {
  return (p, r, lo, hi, at) => {
    if (Math.min(hi[0] - lo[0], hi[1] - lo[1]) < STOREY) return false;
    const dx = r[0] - p[0], dz = r[1] - p[1], length = Math.hypot(dx, dz) || 1, shade = 0.9 * wallLight(dz / length, -dx / length);
    const plot = shell.plots ? hashOf(shell.seed + model.pieces.indexOf(at) + 1) : shell.seed;
    const wall = facadeWall(shell.style, plot, length, shell.area, shade, !!shell.front, shell.grid?.bay);
    piece(facades, shell, { a: p, wall, shade, roof: hi, color: shell.plots?.(plot) ?? shell.wall }, p, r, lo[0], lo[1], hi[0], hi[1]);
    return true;
  };
}
