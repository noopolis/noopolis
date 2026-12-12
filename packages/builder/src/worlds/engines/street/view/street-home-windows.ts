// The window of a home in the society that its people open to lean out of (the applause, house-routines.ts windowSpot):
// whoever stands at a window with its sill ahead opens the real window of the place's building before them
// (city-map-windows.ts placeWindows), its leaves swinging out over a second (window-leaves.ts), and shuts it once they
// have gone. Looks only.
import type { Society } from "@noopolis/model";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMapLayout } from "../layout/city-map-layout.ts";
import { placeBuildingWindows } from "../layout/city-map-places.ts";
import type { PlaceWindow } from "../layout/city-map-windows.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { windowLeaves } from "./window-leaves.ts";

// What is done leaning out of an open window (home-poses.ts), how long a window takes to open or shut (seconds), how far
// ahead of someone's feet their window may be, and a jump in time past which windows are where their people leave them.
const OUT = new Set(["applaud", "cheer", "pots", "window"]), OPEN = 1, NEAR = 1.2, JUMP = 5;

interface Opened { window: PlaceWindow; open: number; held: boolean }

/** The leaves of the society's home windows its people have opened, frame by frame. */
export interface HomeWindows { poses(people: readonly StreetPose[], seconds: number): StreetPose[] }

export function homeWindows(project: Society): HomeWindows {
  const windows = new Map<string, PlaceWindow[]>(), opened = new Map<string, Opened>();
  let last = NaN;
  // The windows of the home building `at` stands in, worked out once a building.
  const homeOf = (at: readonly number[]): PlaceWindow[] => {
    const layout = cityMapLayout(project), x = at[0] ?? 0, z = at[2] ?? 0;
    const placed = layout.placed.find(({ site }) => site.building && site.place.kind === "house" && inFootprint([x, z], site.building.rings));
    if (!placed?.site.building) return [];
    const id = placed.site.place.id, known = windows.get(id);
    if (known) return known;
    const found = placeBuildingWindows(layout.map, placed.site.building, placed.footprint?.levels, placed.face.at);
    windows.set(id, found);
    return found;
  };
  // The window before someone at their sill: on their storey, nearest the point a step ahead of them.
  const windowOf = (pose: StreetPose): PlaceWindow | undefined => {
    const [x = 0, y = 0, z = 0] = pose.at ?? [], h = pose.heading ?? 0, ax = x + Math.cos(h) * .3, az = z + Math.sin(h) * .3;
    let best: PlaceWindow | undefined, gap = NEAR;
    for (const w of homeOf(pose.at ?? [])) {
      const d = Math.hypot(w.at[0] - ax, w.at[1] - az);
      if (w.y0 > y - .2 && w.y0 < y + 1.2 && d < gap) [best, gap] = [w, d];
    }
    return best;
  };
  return {
    poses(people, seconds) {
      const step = seconds - last, jumped = !(Math.abs(step) < JUMP);
      last = seconds;
      for (const o of opened.values()) o.held = false;
      for (const pose of people) {
        const rest = pose["rest"] as { act?: string; sill?: number } | undefined;
        if (pose.moving || rest?.sill === undefined || !OUT.has(rest.act ?? "") || pose.id.startsWith("applause.")) continue;
        const window = windowOf(pose);
        if (!window) continue;
        const key = `${window.key}.${window.storey}.${window.at[0].toFixed(2)}`;
        const known = opened.get(key) ?? { window, open: jumped ? 1 : 0, held: true };
        known.held = true;
        opened.set(key, known);
      }
      const out: StreetPose[] = [];
      for (const [key, o] of opened) {
        o.open = jumped ? (o.held ? 1 : 0) : Math.max(0, Math.min(1, o.open + (o.held ? 1 : -1) * Math.max(0, step) / OPEN));
        if (!o.open && !o.held) { opened.delete(key); continue; }
        const { at, n, y0, y1, hw, slide } = o.window;
        out.push(...windowLeaves("home." + key, { wall: [at[0], y0, at[1]], out: n, half: hw, lo: 0, hi: y1 - y0, slide }, o.open));
      }
      return out;
    },
  };
}
