// What a frame's water shows of the moment (scene-frame.ts WaterFrame): its clock, the playback's idle seconds, held
// still for a viewer who asks for reduced motion, and the boats nearest the middle of the view, whose wakes it draws.
import type { SceneCamera } from "../layout/index.ts";
import { WAKES, type TrafficItem, type WaterFrame } from "../three/index.ts";

/** The water of a frame, or null when no boat is drawn and the clock stands at zero. */
export function waterFrame(traffic: readonly TrafficItem[] | undefined, motion: unknown, camera: SceneCamera): WaterFrame | null {
  const clock = motion && typeof motion === "object" && "idle" in motion && typeof motion.idle === "number"
    && !("reducedMotion" in motion && motion.reducedMotion) ? motion.idle : 0;
  // The items are the street's traffic instances, which name their mode.
  const boats = (traffic ?? []).filter((item) => "mode" in item && item.mode === "boat");
  if (!boats.length && !clock) return null;
  const middle = (item: TrafficItem): number => {
    const { x, y } = camera.project(item.at);
    return Math.hypot(x - camera.w / 2, y - camera.h / 2);
  };
  const wakes = new Float32Array(WAKES * 4);
  boats.map((item) => [middle(item), item] as const).filter(([d]) => Number.isFinite(d)).sort((a, b) => a[0] - b[0]).slice(0, WAKES)
    .forEach(([, { at, turn }], i) => wakes.set([at[0] ?? 0, at[2] ?? 0, turn[0] ?? 0, turn[1] ?? 0], i * 4));
  return { clock, wakes };
}
