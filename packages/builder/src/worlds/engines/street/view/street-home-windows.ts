// The window of a home in the society that its people open to lean out of (the applause, house-routines.ts windowSpot):
// whoever stands at a window with its sill ahead opens the real window of the place's building before them
// (city-map-windows.ts placeWindows), its leaves swinging out over a second (window-leaves.ts), and shuts it once they
// have gone. Seen with the walls up (no cutaway open on it), the window shows as a neighbour's does: its glass left out
// (windowGlassFigure), the lit room behind it and its people at the sill. Looks only.
import type { Society } from "@noopolis/model";
import { inFootprint } from "../../../shared/layout/index.ts";
import { cityMapLayout } from "../layout/city-map-layout.ts";
import { placeBuildingWindows, windowGlassFigure } from "../layout/city-map-places.ts";
import type { PlaceWindow } from "../layout/city-map-windows.ts";
import type { StreetPose } from "../three/street-movement.ts";
import type { BalconyPassage } from "./street-home-walk.ts";
import { windowLeaves } from "./window-leaves.ts";

// What is done leaning out of an open window (home-poses.ts), how long a window takes to open or shut (seconds), how far
// ahead of someone's feet their window may be, and a jump in time past which windows are where their people leave them.
const OUT = new Set(["applaud", "cheer", "pots", "window"]), OPEN = 1, NEAR = 1.2, JUMP = 5;

interface Opened { place: string; window: PlaceWindow; open: number; held: boolean; crossing?: number; people: StreetPose[] }

/** A cutaway open on a building (`id`), `amount` of the way. */
export interface Cutaway { id?: string | null | undefined; amount?: number | undefined }

/** A home window standing open, seen with the walls up: the glass figure left out, and the props and people drawn. */
export interface WallsUp { shut: Set<string>; props: StreetPose[]; people: StreetPose[] }

/** The leaves of the society's home windows its people have opened, frame by frame. */
export interface HomeWindows {
  poses(people: readonly StreetPose[], seconds: number): StreetPose[];
  /** What the open windows add where `cut` leaves their walls up. */
  wallsUp(cut: Cutaway | undefined): WallsUp;
}

export function homeWindows(project: Society): HomeWindows {
  const windows = new Map<string, PlaceWindow[]>(), opened = new Map<string, Opened>();
  let last = NaN;
  // The windows of the home building `at` stands in, worked out once a building.
  const homeOf = (at: readonly number[], placeId?: string): { place: string; windows: PlaceWindow[] } | undefined => {
    const cached = placeId && windows.get(placeId);
    if (placeId && cached) return { place: placeId, windows: cached };
    const layout = cityMapLayout(project), x = at[0] ?? 0, z = at[2] ?? 0;
    const placed = layout.placed.find(({ site }) => site.building && site.place.kind === "house" &&
      (placeId ? site.place.id === placeId : inFootprint([x, z], site.building.rings)));
    if (!placed?.site.building) return undefined;
    const place = placed.site.place.id, known = windows.get(place);
    if (known) return { place, windows: known };
    const found = placeBuildingWindows(layout.map, placed.site.building, placed.footprint?.levels, placed.face.at);
    windows.set(place, found);
    return { place, windows: found };
  };
  // The window before someone at their sill: on their storey, nearest the point a step ahead of them.
  const windowOf = (pose: StreetPose, passage?: BalconyPassage): { place: string; window: PlaceWindow } | undefined => {
    const [x = 0, y = 0, z = 0] = pose.at ?? [], h = pose.heading ?? 0, ax = x + Math.cos(h) * .3, az = z + Math.sin(h) * .3;
    const home = homeOf(pose.at ?? [], passage?.door.place);
    if (home && passage) {
      const [dx, dy, dz] = passage.door.at;
      const window = home.windows.find(w => Math.hypot(w.at[0] - dx, w.at[1] - dz, w.y0 - dy) < .02);
      return window && { place: home.place, window };
    }
    let best: PlaceWindow | undefined, gap = NEAR;
    for (const w of home?.windows ?? []) {
      const d = Math.hypot(w.at[0] - ax, w.at[1] - az);
      if (w.y0 > y - .2 && w.y0 < y + 1.2 && d < gap) [best, gap] = [w, d];
    }
    return home && best && { place: home.place, window: best };
  };
  return {
    poses(people, seconds) {
      const step = seconds - last, jumped = !(Math.abs(step) < JUMP);
      last = seconds;
      for (const o of opened.values()) { o.held = false; o.people = []; delete o.crossing; }
      for (const pose of people) {
        const rest = pose["rest"] as { act?: string; sill?: number } | undefined;
        const passage = pose["balconyPassage"] as BalconyPassage | undefined;
        if (pose.id.startsWith("applause.") || (!passage && (pose.moving || rest?.sill === undefined || !OUT.has(rest.act ?? "")))) continue;
        const found = windowOf(pose, passage);
        if (!found) continue;
        const { place, window } = found, key = windowGlassFigure(place, window);
        const known = opened.get(key) ?? { place, window, open: jumped ? 1 : 0, held: true, people: [] };
        if (passage) known.crossing = Math.max(known.crossing ?? 0, passage.open);
        known.held = true;
        known.people.push(pose);
        opened.set(key, known);
      }
      const out: StreetPose[] = [];
      for (const [key, o] of opened) {
        o.open = o.crossing ?? (jumped ? (o.held ? 1 : 0) : Math.max(0, Math.min(1, o.open + (o.held ? 1 : -1) * Math.max(0, step) / OPEN)));
        if (!o.open && !o.held) { opened.delete(key); continue; }
        const { at, n, y0, y1, hw, slide } = o.window;
        out.push(...windowLeaves("home." + key, { wall: [at[0], y0, at[1]], out: n, half: hw, lo: 0, hi: y1 - y0, slide }, o.open));
      }
      return out;
    },
    wallsUp(cut) {
      const up: WallsUp = { shut: new Set(), props: [], people: [] };
      for (const [key, { place, window: w, open, people }] of opened) {
        if (!open || (cut?.id === place && (cut.amount ?? 0) > .5)) continue;
        up.shut.add(key);
        // The lit room behind, on the floor its people stand on, and they themselves at the sill as the street sees them.
        const floor = people[0]?.at?.[1] ?? w.y0 - .35, heading = Math.atan2(w.n[1], w.n[0]);
        up.props.push({ id: "home.room." + key, at: [w.at[0] - w.n[0] * .02, floor, w.at[1] - w.n[1] * .02], heading, mode: "cart",
          vehicleModel: "window-room", parked: true, moving: false, offstage: false, posture: "standing", scale: 1, windowLit: true });
        for (const pose of people) up.people.push({ ...pose, inside: undefined, windowLit: true });
      }
      return up;
    },
  };
}
