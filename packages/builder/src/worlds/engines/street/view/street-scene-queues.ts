import type { SceneDynamics } from "@noopolis/model";
import type { NormalizedLiveFrame } from "../../../core/index.ts";
import type { Anchor } from "../../../shared/layout/index.ts";
import type { StreetPose } from "../three/street-movement.ts";

// Reuse the venue's walkable route from the door to its first guest spot. Each rank stands
// 90 cm behind the preceding one along that route. No visitor occupies a permanent seat.
const visible = 32;
type Locate = (place: string, id: string) => Anchor;
type Placed = Exclude<Anchor, { offstage: true }>;
type Route = ReturnType<NonNullable<Placed["indoor"]>>;

export function createSceneQueues(scene: SceneDynamics, locate: Locate, scale: number, canvas: HTMLCanvasElement) {
  const paths = new WeakMap<Placed, { enter: Route; gap: number }>();
  function approach(spot: Placed) {
    if (!spot.indoor) return;
    let path = paths.get(spot);
    if (!path) {
      const enter = spot.indoor(undefined, spot);
      const length = enter.legs?.reduce((sum, leg) => sum + leg.span, 0) ?? 0;
      if (!length) return;
      path = { enter, gap: .9 * (spot.interiorScale ?? scale) / length };
      paths.set(spot, path);
    }
    return path;
  }
  return (poses: StreetPose[], frame: NormalizedLiveFrame | null | undefined, open?: string, floor?: number) => {
    const start = poses.length;
    const t = frame ? Math.max(0, Math.min(1, 1 + frame.renderTick - frame.tick)) : 1;
    if (open) for (const q of frame?.queues ?? []) {
      const place = scene.queues[q.id]?.at;
      if (!place || place !== open || !(q.waiting || (q.before && t < 1))) continue;
      const rank = (index: number) => {
        if (index >= visible) return;
        const spot = locate(place, "scene." + q.id + "." + index);
        if (!spot.offstage && spot.inside?.id === place && spot.inside.floor === floor) return spot;
      };
      const head = rank(0);
      if (!head) continue;
      const path = approach(head), id = (n: number) => q.seed + "." + q.id + "." + n;
      if (path && t < 1) for (let i = 0; i < Math.min(visible, q.before, q.departed - q.left); i++) {
        const progress = (1 - i * path.gap) * (1 - t);
        if (progress <= 0) break;
        const step = path.enter(progress, scale);
        if (step.inside.floor === floor) poses.push({ ...step, heading: step.heading + Math.PI, id: id(q.left + i + 1), moving: true });
      }
      for (let i = 0; i < Math.min(visible, q.waiting); i++) {
        const visitor = q.departed + i + 1, old = visitor - q.left - 1;
        if (path) {
          const end = 1 - i * path.gap;
          if (end < 0) break;
          const from = old < q.before ? Math.max(0, 1 - old * path.gap) : 0;
          const step = path.enter(from + (end - from) * t, scale);
          if (step.inside.floor !== floor) continue;
          const moving = t < 1 && end !== from;
          const heading = !i && !moving ? head.heading ?? step.heading : step.heading;
          poses.push({ ...step, id: id(visitor), moving, heading });
          continue;
        }
        // Open venues without a door router still provide distinct standing places.
        const spot = rank(i);
        if (!spot) continue;
        const prev = t < 1 && old < q.before && old !== i && rank(old);
        const at = prev ? prev.at.map((x, k) => x + ((spot.at[k] ?? x) - x) * t) : [...spot.at];
        poses.push({ id: id(visitor), inside: spot.inside, mode: "walk", scale: spot.interiorScale ?? scale,
          at, heading: spot.heading ?? 0, moving: !!prev });
      }
    }
    const shown = String(poses.length - start);
    if (canvas.dataset["queueVisitors"] !== shown) canvas.dataset["queueVisitors"] = shown;
  };
}
