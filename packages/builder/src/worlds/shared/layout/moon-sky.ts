import type { AxisView } from "./scene-camera.ts";
import type { MoonLight } from "./city-lighting.ts";

export interface MoonSkyPlace {
  /** Horizontal position 0..1 across the stage. */
  x: number;
  /** Vertical position 0..1 across the stage. */
  y: number;
  /** Apparent radius as a fraction of stage width. */
  radius: number;
  /** Illuminated fraction 0..1. */
  phase: number;
  /** Bright limb angle in radians for CSS rotation. */
  limb: number;
}

/** Project the moon direction into the orbit-pane sky for a CSS disc overlay. */
export function moonSkyPlace(view: AxisView, moon: MoonLight): MoonSkyPlace | null {
  if (!moon.visible) return null;
  const d = moon.direction;
  const depth = d[0] * view.front[0] + d[1] * view.front[1] + d[2] * view.front[2];
  if (depth <= 0.08) return null;
  const rx = (d[0] * view.right[0] + d[1] * view.right[1] + d[2] * view.right[2]) / depth;
  const dy = (d[0] * view.down[0] + d[1] * view.down[1] + d[2] * view.down[2]) / depth;
  const x = 0.5 + rx * 0.44;
  const y = 0.44 - dy * 0.4;
  const radius = 0.018 + 0.014 * Math.min(1, moon.elevation / 55);
  return { x, y, radius, phase: moon.illuminated, limb: moon.brightLimb };
}