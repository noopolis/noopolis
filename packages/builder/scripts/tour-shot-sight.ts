// Whether the tour's street camera ever stood in a wall or lost its subject behind one: the probe samples the eye as
// drawn (data-camera-eye) and the followed body (data-follow-at) on every frame, and this checks each against the map.
import { cityMapFor } from "../src/worlds/engines/street/layout/city-map-crop.ts";
import { shotWorld } from "../src/worlds/engines/street/layout/street-shot-world.ts";
import { clearView, type Vec3 } from "../src/worlds/engines/street/layout/street-shot.ts";

/** One drawn frame of a street eye: the shot, whether the veil hid it, the eye, the followed body and any open cutaway. */
export interface EyeSample { at: number; shot: string; veil: string; eye: string; follow: string; cutaway: string }

declare global { interface Window { eyeSamples?: EyeSample[] } }

const point = (text: string): Vec3 | undefined => {
  const [x, y, z] = text.split(" ").map(Number);
  return x === undefined || y === undefined || z === undefined || [x, y, z].some(Number.isNaN) ? undefined : [x, y, z];
};

/** The frames the viewer saw with the eye in a building or a building between it and the body it follows. Indoor shots
 *  (an open cutaway) keep to their room and are left out. */
export function blockedEyes(samples: readonly EyeSample[], city: string): EyeSample[] {
  const world = shotWorld(cityMapFor(city));
  return samples.filter(s => {
    const eye = point(s.eye), body = point(s.follow);
    if (!eye || !body || s.cutaway || /^(in|dark)$/.test(s.veil)) return false;
    return !clearView(world, eye, body, .12);
  });
}

// Runs in the page: records every frame the street eye is drawn, until the tour ends.
export function sampleEyes(): void {
  const samples: EyeSample[] = [];
  window.eyeSamples = samples;
  const start = performance.now();
  const read = (): void => {
    const d = document.querySelector<HTMLElement>(".orbit-pane")?.dataset ?? {};
    if (d["cameraEye"]) samples.push({ at: Math.round(performance.now() - start), shot: d["tourShot"] ?? "", veil: d["tourVeil"] ?? "",
      eye: d["cameraEye"], follow: d["followAt"] ?? "", cutaway: d["cutaway"] ?? "" });
    if (!["complete", "stopped"].includes(d["tour"] ?? "")) requestAnimationFrame(read);
  };
  requestAnimationFrame(read);
}
