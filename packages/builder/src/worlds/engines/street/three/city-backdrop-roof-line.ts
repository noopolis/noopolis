// A backdrop building's roof line over its walls: how high it stands over a point, where it folds or steps along a
// wall, and its height at either end of each straight run, for its own walls and for the party walls it shares.
import { ROOF_WALL_BAND } from "../layout/city-map-roof-draw.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { roofHeight, type RoofModel } from "../layout/city-map-roof-model.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { realRoofBreaks, realRoofRun } from "./city-backdrop-real-roofs.ts";
import { ridgeHeight, splitAtFolds, type Gable } from "./city-backdrop-ridges.ts";

/** What of a backdrop building's shell its roof line is read from. */
export interface Shell { building: { index: number }; model?: RoofModel; platform?: { eave: number }; spire?: { eave: number }; dome?: { eave: number }; gable?: Gable; top: number }

/** Height of a shell's wall top (its roof line) over a point of its footprint. */
export function heightAt(shell: Shell, x: number, z: number): number {
  if (shell.model) return GROUND_Y + roofHeight(shell.model, x, z);
  if (shell.platform) return shell.platform.eave;
  if (shell.dome) return shell.dome.eave;
  if (shell.spire) return shell.spire.eave;
  return shell.gable ? ridgeHeight(shell.gable, x, z) : shell.top;
}

/** The walls' top over a front from a to b: under a surveyed roof the lowest it stands there. */
export const eaveOver = (s: Shell, { a, b }: { a: Point2; b: Point2 }): number => s.model
  ? Math.min(...[.1, .3, .5, .7, .9].map((t) => heightAt(s, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))) : s.platform?.eave ?? s.gable?.eave ?? s.top;

/** An edge, split where it crosses a ridge or a valley so the wall top follows each gable. */
export const splitAtRidge = (shell: Shell, a: Point2, b: Point2): Point2[] =>
  shell.model ? realRoofBreaks(shell.model, a, b) : splitAtFolds(shell.gable, a, b);

// A step in the narrow strip where the roof omits its upright side is closed by the
// outer wall. Read the roof halfway into that strip, to the left of the oriented edge.
// Keep wall coordinates on the footprint and read adjacent roofs at the actual contact.
function innerLine(a: Point2, b: Point2): [Point2, Point2, number, number] {
  const dx = b[0] - a[0], dz = b[1] - a[1], k = ROOF_WALL_BAND / (2 * Math.hypot(dx, dz) || 1);
  const x = -dz * k, z = dx * k;
  return [[a[0] + x, a[1] + z], [b[0] + x, b[1] + z], x, z];
}

function wallBreaks(shell: Shell, a: Point2, b: Point2): Point2[] {
  if (shell.model?.edgeSlack === undefined) return splitAtRidge(shell, a, b);
  const [p, r, x, z] = innerLine(a, b);
  const cuts = realRoofBreaks(shell.model, p, r);
  return cuts.map(([u, v], i) => i === 0 ? a : i === cuts.length - 1 ? b : [u - x, v - z]);
}

/** An edge split where either roof line folds or steps: a party wall follows the roof on both its sides. */
export function splitAtBoth(shell: Shell, peer: Shell | undefined, a: Point2, b: Point2): Point2[] {
  const mine = wallBreaks(shell, a, b);
  if (!peer) return mine;
  const dx = b[0] - a[0], dz = b[1] - a[1], square = dx * dx + dz * dz || 1;
  const along = (p: Point2): number => ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / square;
  const ts = [...mine, ...splitAtRidge(peer, a, b)].map(along).sort((p, q) => p - q), out: Point2[] = [a];
  for (const t of ts) if (t > 1e-4 && t < 1 - 1e-4 && t - along(out[out.length - 1]!) >= 1e-4) out.push([a[0] + dx * t, a[1] + dz * t]);
  out.push(b);
  return out;
}

/** The roof line at either end of a run between two splits: a real roof's read just inside the run, so a step at an end
 *  belongs to the run it bounds. */
export function runOf(shell: Shell, p: Point2, r: Point2, outer = false): [number, number] {
  if (!shell.model) return [heightAt(shell, p[0], p[1]), heightAt(shell, r[0], r[1])];
  if (outer && shell.model.edgeSlack !== undefined) [p, r] = innerLine(p, r);
  return realRoofRun(shell.model, p, r);
}

// A set-back this shallow (units, 1.2 m) is a flaw of the roof model, not a terrace. A step on it is this tall or more.
const LEDGE_DEPTH = .5, LEDGE_STEP = .5, LEDGE_PROBE = .05;

/** Whether an upright side of the roof stands on a narrow ledge behind a run's wall top, so the front seems to go on
 *  above it. A slope, however steep, is no ledge. */
export function onLedge(shell: Shell, p: Point2, r: Point2, top: number): boolean {
  if (!shell.model) return false;
  const dx = r[0] - p[0], dz = r[1] - p[1], length = Math.hypot(dx, dz) || 1;
  const height = (d: number): number => heightAt(shell, (p[0] + r[0]) / 2 - dz / length * d, (p[1] + r[1]) / 2 + dx / length * d);
  if (height(LEDGE_DEPTH) < top + LEDGE_STEP) return false;
  for (let d = LEDGE_PROBE, last = top; d < LEDGE_DEPTH + 1e-6; d += LEDGE_PROBE) {
    const next = height(d);
    if (next > last + LEDGE_STEP) return true;
    last = next;
  }
  return false;
}

/** Whether a twin part's wall stands over this one's between p and r: it is taller there, or as tall and drawn first. */
export function covers(twin: Shell, shell: Shell, p: Point2, r: Point2): boolean {
  const mx = (p[0] + r[0]) / 2, mz = (p[1] + r[1]) / 2, mine = heightAt(shell, mx, mz), theirs = heightAt(twin, mx, mz);
  return theirs > mine + 1e-3 || (theirs > mine - 1e-3 && twin.building.index < shell.building.index);
}
