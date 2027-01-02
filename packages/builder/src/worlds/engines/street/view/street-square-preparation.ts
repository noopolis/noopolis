// The first live picture need not wait for an empty square. Use idle time after it to
// prepare the same obstacles and standing places as an ordinary visit, nearest first.
import { qualityChoice, type WorkSteps } from "../../../core/index.ts";
import { visibleGroundBounds, type SceneCamera } from "../../../shared/layout/index.ts";
import { automaticPhone } from "../../../shared/three/index.ts";
import type { CrowdPlaceArea } from "../layout/street-crowd-index.ts";
import { squareSlotSteps } from "../layout/street-square-slots.ts";
import { prepareCrowdGround } from "./crowd-ground.ts";
import { createIdlePreparer, type IdlePreparer } from "./street-idle-prepare.ts";

export function* nearbySquares(scene: { readonly mapCity?: string | undefined }, areas: readonly CrowdPlaceArea[],
  camera: SceneCamera, seed: string, scale: number, blocked: (x: number, z: number) => boolean): WorkSteps<void> {
  if (!scene.mapCity || camera.perspective) return;
  const [l, r, n, f] = visibleGroundBounds(camera, areas[0]?.y ?? .33, 12);
  const near = areas.filter(a => a.obstructed && !a.walled && a.x + a.halfW >= l && a.x - a.halfW <= r && a.z + a.halfD >= n && a.z - a.halfD <= f);
  if (!near.length) return;
  const distance = (a: CrowdPlaceArea) => (a.x - (l + r) / 2) ** 2 + (a.z - (n + f) / 2) ** 2;
  near.sort((a, b) => distance(a) - distance(b));
  yield* prepareCrowdGround(scene, scene.mapCity);
  for (const area of near) yield* squareSlotSteps(area, seed, scale, blocked);
}

export function idleSquares(space: HTMLElement | null, signal: AbortSignal, prepare: (camera: SceneCamera) => WorkSteps<void>) {
  if (!space || !("requestIdleCallback" in globalThis) || !(globalThis.navigator?.maxTouchPoints > 0) ||
      !automaticPhone() || qualityChoice() !== "auto") return () => {};
  let idle: IdlePreparer | undefined, steps: WorkSteps<void> | undefined;
  const fingers = new Set<number>();
  const resume = () => {
    if (steps && !idle && !fingers.size && !signal.aborted) idle = createIdlePreparer(steps);
  };
  const pause = () => { idle?.dispose(); idle = undefined; };
  const opts = { signal, passive: true, capture: true };
  const lift = (event: PointerEvent) => { fingers.delete(event.pointerId); resume(); };
  space.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch") { fingers.add(event.pointerId); pause(); }
  }, opts);
  space.addEventListener("pointerup", lift, opts);
  space.addEventListener("pointercancel", lift, opts);
  signal.addEventListener("abort", pause, { once: true });
  let started = false;
  return (camera: SceneCamera) => {
    if (started || signal.aborted) return;
    started = true;
    steps = (function* () { yield* prepare(camera); steps = undefined; idle = undefined; })();
    resume();
  };
}
