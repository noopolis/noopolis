// The neighbourhood's applause for health workers on the evenings a real custom held one where the scene stands
// (@noopolis/model public-applause.ts: the scene's `liveSession.date`, its city's time zone). Neighbours step out to
// the lit windows and balconies of the buildings around the society's homes, clap at their own pace, some cheer or bang
// a pot, then go back in; the start and the end ripple out across the block from the homes. Far bodies draw as the
// crowd's cheap instances, near ones posed (body-rest-acting.ts). Looks only: the simulation never sees them.
//
// Sound: the engine has no audio path. `now` is the hook an audio layer reads each frame: how many clap, cheer and bang
// pots, and whether a car horn sounds.
import { applauseNear, sceneDate, type ApplauseOccasion, type ApplauseStyle, type Society } from "@noopolis/model";
import type { HomeAct, Point2 } from "../../../shared/layout/index.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded } from "../layout/city-map-data.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import { windowSpots, type WindowSpot } from "../three/facade-window-spots.ts";
import type { StreetPose } from "../three/street-movement.ts";

/** What the applause sounds like this frame: its custom, how it is kept, and how many neighbours do what. */
export interface ApplauseNow { custom: string; styles: readonly ApplauseStyle[]; clapping: number; cheering: number; pots: number; horn: boolean }

// How far around a home neighbours come out (units), what share of the lit windows do, at most how many, and about how
// many at one building's windows, so a tower does not take the whole block. Buenos Aires clapped from its balconies:
// a plain window is taken at FRAMED the odds of a balcony.
const REACH = 45, SHARE = .55, MOST = 160, EACH = 14, FRAMED = .6;
// Seconds: how early the first come out before the hour, how the start travels from the homes, the longest stragglers'
// wait, the step to the window, and the horns' times after the start.
const EARLY = 45, RIPPLE = 2, STRAGGLE = 30, STEP = 1.5, HORNS = [6, 19, 33, 52, 71];

const unit = (n: number, salt: number): number => {
  let h = Math.imul(n ^ Math.imul(salt, 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

interface Neighbour { spot: WindowSpot; appear: number; leave: number; act: HomeAct; finale: boolean }

/** Who comes out for one occasion, each with their own times and act, in seconds after its hour. */
export function neighboursFor(spots: readonly WindowSpot[], occasion: ApplauseOccasion): Neighbour[] {
  const styles = occasion.custom.styles, seconds = (occasion.end - occasion.start) * 60;
  // Each building's share of its lit windows, spread over all its fronts and floors.
  const lit = new Map<number, number>();
  for (const spot of spots) lit.set(spot.building, (lit.get(spot.building) ?? 0) + 1);
  const out = spots.filter((spot, i) => unit(i, 1) < Math.min(SHARE, EACH / (lit.get(spot.building) ?? 1)) * (spot.balcony ? 1 : FRAMED));
  return out.slice(0, MOST).map((spot, i) => {
    const appear = -EARLY + spot.reach * RIPPLE + unit(i, 2) * STRAGGLE, roll = unit(i, 4);
    const act: HomeAct = styles.includes("pots") && roll < .12 ? "pots" : (styles.includes("cheer") || styles.includes("singing")) && roll < .28
      ? "cheer" : "applaud";
    return { spot, appear, leave: appear + seconds * (.6 + .65 * unit(i, 3)), act, finale: act === "applaud" && unit(i, 5) < .35 };
  });
}

/** One neighbour's pose `t` seconds after the hour, or undefined while indoors. */
export function neighbourPose(n: Neighbour, t: number, scale: number): StreetPose | undefined {
  if (t < n.appear || t > n.leave + STEP) return undefined;
  // Out of the room to the window (from behind the wall, which hides them) and back in.
  const out = Math.min(1, (t - n.appear) / STEP, (n.leave + STEP - t) / STEP), back = (1 - out) * .5, { at, out: [ox, oz] } = n.spot;
  const act: HomeAct = t < n.appear + STEP + 2 || t > n.leave ? "window" : n.finale && t > n.leave - 15 ? "cheer" : n.act;
  return { id: "applause." + n.spot.id, at: [at[0] - ox * back, at[1], at[2] - oz * back], heading: n.spot.heading, mode: "walk",
    posture: "standing", moving: false, offstage: false, scale, windowLit: true, standsOn: n.spot.building, rest: { kind: "stand", act } };
}

export interface StreetApplause {
  /** The neighbours out at their windows at local `minute` (after midnight), `elapsed` minutes into the run. */
  poses(minute: number | undefined, elapsed: number): StreetPose[];
  readonly now: ApplauseNow | undefined;
}

/** The applause around a street scene's homes, or one that never shows where no date, city or custom gives one. */
export function streetApplause(city: StreetScene, project: Society, scale: number): StreetApplause {
  const timeZone = city.mapCity ? cityById(city.mapCity).definition.timeZone : undefined, start = project.liveSession?.date;
  const homes: Point2[] = [...city.places.values()].filter((site) => site.kind === "house").slice(0, 4).map((site) => [site.building.x, site.building.z]);
  let now: ApplauseNow | undefined, spots: WindowSpot[] | undefined, crowd: { key: string; people: Neighbour[] } | undefined;
  const none: StreetApplause = { poses: () => [], now: undefined };
  if (!timeZone || !start || !homes.length || !city.mapCity) return none;
  const mapCity = city.mapCity;
  return {
    poses(minute, elapsed) {
      now = undefined;
      if (minute === undefined || !cityMapLoaded(mapCity)) return [];
      // The run's day: the minute it began, then whole days since.
      const day = Math.floor((((minute - elapsed) % 1440 + 1440) % 1440 + elapsed) / 1440);
      const occasion = applauseNear({ timeZone, city: mapCity }, sceneDate(start, day), minute, 2);
      if (!occasion) return [];
      if (!spots) {
        const map = cityMapFor(mapCity, city.mapArea), seen = new Set<string>();
        spots = homes.flatMap((home) => windowSpots(map, home, REACH, homes)).filter((s) => !seen.has(s.id) && !!seen.add(s.id))
          .sort((a, b) => a.reach - b.reach);
      }
      const key = occasion.custom.id + day;
      if (crowd?.key !== key) crowd = { key, people: neighboursFor(spots, occasion) };
      const t = (minute - occasion.start) * 60, out: StreetPose[] = [];
      for (const n of crowd.people) {
        const pose = neighbourPose(n, t, scale);
        if (pose) out.push(pose);
      }
      const doing = (act: HomeAct): number => out.filter((p) => (p["rest"] as { act?: HomeAct }).act === act).length;
      now = { custom: occasion.custom.id, styles: occasion.custom.styles, clapping: doing("applaud"), cheering: doing("cheer"), pots: doing("pots"),
        horn: occasion.custom.styles.includes("horns") && HORNS.some((h) => t >= h && t < h + 1.2) };
      return out;
    },
    get now() { return now; },
  };
}
