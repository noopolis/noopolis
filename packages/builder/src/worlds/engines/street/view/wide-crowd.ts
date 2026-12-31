// The crowd of a wide view of a running city. From there nobody sees a person's single step, so who walks where is
// worked out again only when they have moved a visible bit, a little beyond the canvas on all sides, and stands while the
// camera moves within that. Every place follows from the clock's step alone, so a replay shows the same crowd.
import { inGroundView, screenToPlane, visibleGroundBounds, visibleGroundEdges, type GroupColorKey, type SceneCamera } from "../../../shared/layout/index.ts";
import type { Figure } from "../../../shared/three/index.ts";
import { unitsPerCrowdStep } from "../layout/street-walk-pace.ts";
import { walkerStamp, type WalkerStamp } from "./street-walker-visuals.ts";

/** Units across the view from which on a crowd is a wide one, and how far, CSS pixels, a runner may move unseen. */
const WIDE = 320, UNSEEN = .4;
/** The ground beyond the canvas a crowd is placed on, as a part of its longer side. */
const BEYOND = .12;
/** Ground beyond the picture for whoever stands above or below it, units. */
const SPARE = 12;
/** The fastest of the crowd, a jogger, in walking paces. */
const RUN = 1.85;

/** Someone of the crowd who is more than a far figure, such as a guide: drawn anew in each frame, for their marks follow the view. */
export type Marked = readonly [at: ArrayLike<number>, group: GroupColorKey, id: string, moving: boolean, size: number, guide: boolean, child: boolean];
export interface WideCrowd {
  readonly tick: number;
  readonly stamp: WalkerStamp;
  readonly bounds: readonly [number, number, number, number];
  /** The ground it is placed on, and the ground a view may show of it. */
  readonly edges: Float64Array; readonly inner: Float64Array;
  /** What it was placed from besides the clock and the view; others are placed when one of these is another. */
  readonly from: readonly unknown[];
  /** Its walkers, and what they were placed for: how many walk after the riders and drivers are taken off, and who stood in their way. */
  walkers?: undefined | { readonly far: readonly Figure[]; readonly marked: readonly Marked[]; readonly travelling: number; readonly reserved: readonly Spot[] };
}
interface Spot { readonly x: number; readonly y?: number; readonly z: number }

/** The walkers of a kept crowd if placing them anew would show the same: as many walk, there is `room` for all of them,
 *  and whoever they step aside for has moved no visible bit. */
export function keptWalkers(kept: WideCrowd | null, travelling: number, room: number, reserved: readonly Spot[], scale: number): WideCrowd["walkers"] {
  const walkers = kept?.walkers, near = UNSEEN / scale;
  return walkers && walkers.travelling === travelling && walkers.far.length + walkers.marked.length < room && walkers.reserved.length === reserved.length
    && walkers.reserved.every(({ x, y = 0, z }, i) => { const now = reserved[i]!; return Math.abs(now.x - x) <= near && Math.abs((now.y ?? 0) - y) <= near && Math.abs(now.z - z) <= near; }) ? walkers : undefined;
}

/** The clock's step a crowd in this view is placed at: steps are halves of each other, so a small zoom changes none. */
export function wideTick(tick: number, camera: SceneCamera, residentScale: number): number {
  const step = 2 ** Math.floor(Math.log2(UNSEEN / (camera.scale * RUN * unitsPerCrowdStep(residentScale))));
  return Math.floor(tick / step) * step;
}

/** The crowd of the last frame if it may stand for this one, else an empty one to fill; null where a crowd is not a wide one. */
export function wideCrowd(kept: WideCrowd | null, camera: SceneCamera, renderTick: number, residentScale: number, groundY: number, from: readonly unknown[]): WideCrowd | null {
  if (camera.perspective || camera.w / camera.scale < WIDE) return null;
  const tick = wideTick(renderTick, camera, residentScale), { w, h } = camera;
  if (kept?.tick === tick && from.every((one, i) => one === kept.from[i])
    && [[0, 0], [w, 0], [w, h], [0, h]].every(([x, y]) => { const at = screenToPlane(camera, x!, y!, groundY); return inGroundView(kept.inner, at[0], at[2]); })) return kept;
  const pad = Math.max(w, h) * BEYOND, around = { ...camera, w: w + 2 * pad, h: h + 2 * pad, ox: camera.ox + pad, oy: camera.oy + pad };
  const edges = visibleGroundEdges(around, groundY, SPARE), inner = visibleGroundEdges(around, groundY, 0);
  return edges && inner ? { tick, from, edges, inner, bounds: visibleGroundBounds(around, groundY, SPARE), stamp: walkerStamp(around, 0, tick, undefined, undefined) } : null;
}
