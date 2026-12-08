import type { AxisView } from "../layout/scene-camera.ts";
import type { MoonLight } from "../layout/city-lighting.ts";
import { moonSkyPlace } from "../layout/moon-sky.ts";

const MOON_KEYS = [
  "--world-moon-x", "--world-moon-y", "--world-moon-r",
  "--world-moon-phase", "--world-moon-limb", "--world-moon-opacity",
] as const;

/** Positions the CSS moon disc on the map stage from the current view and moon light. */
export function applyMoonStage(canvas: HTMLCanvasElement, view: AxisView, moon: MoonLight | undefined): void {
  const stage = canvas.closest<HTMLElement>(".map-stage");
  if (!stage) return;
  const place = moon && moonSkyPlace(view, moon);
  if (!place) {
    stage.classList.remove("has-world-moon");
    for (const key of MOON_KEYS) stage.style.removeProperty(key);
    return;
  }
  stage.classList.add("has-world-moon");
  stage.style.setProperty("--world-moon-x", `${(place.x * 100).toFixed(2)}%`);
  stage.style.setProperty("--world-moon-y", `${(place.y * 100).toFixed(2)}%`);
  stage.style.setProperty("--world-moon-r", `${(place.radius * 100).toFixed(2)}%`);
  stage.style.setProperty("--world-moon-phase", place.phase.toFixed(4));
  stage.style.setProperty("--world-moon-limb", `${place.limb.toFixed(4)}rad`);
  stage.style.setProperty("--world-moon-opacity", Math.min(1, 0.35 + place.phase * 0.65).toFixed(3));
}