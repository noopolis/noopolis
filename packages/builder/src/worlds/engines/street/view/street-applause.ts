// The neighbourhood's applause for health workers on the evenings a real custom held one where the scene stands
// (@noopolis/model public-applause.ts: the scene's `liveSession.date`, its city's time zone). Most lit windows and
// balconies on the street fronts around the society's home open: one or two neighbours start, the block joins within a
// minute, claps, cheers and bangs pots at its peak, then goes back in by turns. Each comes to the window, opens it
// (window-leaves.ts) and leans out over the sill, hands outside, in the lit room the facade shader opens the pane onto
// (facade-window-spots.ts openWindowGrid), or steps out onto the balcony; then shuts it behind them. Far bodies draw as the crowd's cheap instances, near ones posed (body-rest-acting.ts). Looks only: the
// simulation never sees them.
//
// Sound: the engine has no audio path. `now` is the hook an audio layer reads each frame: how many clap, cheer and bang
// pots, and whether a car horn sounds.
import { applauseNear, sceneDate, type ApplauseOccasion, type ApplauseStyle, type Society } from "@noopolis/model";
import type { HomeAct, Point, Point2, SceneCamera } from "../../../shared/layout/index.ts";
import { drawnNear, type OpenWindows, type TrafficInstance } from "../../../shared/three/index.ts";
import { cityById } from "../layout/city-registry.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded } from "../layout/city-map-data.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import { openWindowGrid, STAND_INSIDE, windowSpots, type OpenedHome, type WindowSpot } from "../three/facade-window-spots.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { homeWindows, type Cutaway } from "./street-home-windows.ts";
import { propInstances } from "./street-prop-instances.ts";
import { windowLeaves } from "./window-leaves.ts";

/** What the applause sounds like this frame: its custom, how it is kept, and how many neighbours do what; and the
 * windows standing open for the facade to leave out. */
export interface ApplauseNow {
  custom: string; styles: readonly ApplauseStyle[]; clapping: number; cheering: number; pots: number; horn: boolean; open: OpenWindows;
}

// How far around the home neighbours come out (units), what share of the lit windows open, and at most how many.
const REACH = 60, SHARE = .82, MOST = 2600;
// Seconds after the hour: when the first two start, how long the block takes to join (for a three-minute custom, scaled
// to the custom's length), how far the join travels from the home, the walk to the window, opening it, the step out onto
// a balcony, and the car horns.
const STARTERS = [-7, -2], JOIN = .3, RIPPLE = .3, STEP = 1.2, OPEN = 1, OUT = .6, HORNS = [11, 24, 39, 63, 97];
// What follows `leave`: back in off a balcony, the window shut, the walk back.
const TAIL = OUT + OPEN + STEP;
// How far up to the sill someone steps once the window is open, to lean out over it.
const SILL = .12;
// An adult's drawn height, for fitting someone under a window's head.
const ADULT = 1.22;

const unit = (n: number, salt: number): number => {
  let h = Math.imul(n ^ Math.imul(salt, 0x9e3779b9), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** One neighbour: their spot, when they come to it, start, stop and go back in (seconds after the hour, the window shut
 * and the room left `TAIL` after `leave`), and what they do. */
export interface Neighbour { spot: WindowSpot; appear: number; join: number; leave: number; act: HomeAct; finale: boolean }

/** Who comes out for one occasion, each with their own times and act. */
export function neighboursFor(spots: readonly WindowSpot[], occasion: ApplauseOccasion): Neighbour[] {
  const styles = occasion.custom.styles, seconds = (occasion.end - occasion.start) * 60;
  const chosen = spots.filter((_, i) => unit(i, 1) < SHARE).slice(0, MOST);
  // The two who start it: near the home, picked by the night's draw.
  const first = chosen.map((spot, i) => ({ i, rank: unit(i, 6) * (8 + spot.reach) })).sort((a, b) => a.rank - b.rank).slice(0, STARTERS.length).map((s) => s.i);
  return chosen.map((spot, i) => {
    const starter = first.indexOf(i), u = unit(i, 2), roll = unit(i, 4);
    const join = starter >= 0 ? STARTERS[starter]! : 3 + seconds * JOIN * u ** .7 + spot.reach * RIPPLE;
    // Most go in over the last third; a few leave early.
    const leave = unit(i, 3) < .12 ? seconds * (.45 + .25 * unit(i, 7)) : seconds * (.7 + .32 * unit(i, 7) ** 1.3);
    const act: HomeAct = styles.includes("pots") && roll < .12 ? "pots" : (styles.includes("cheer") || styles.includes("singing")) && roll < .26
      ? "cheer" : "applaud";
    return { spot, appear: join - TAIL - .4 - 4 * unit(i, 8), join, leave: Math.max(leave, join + 20), act, finale: act === "applaud" && unit(i, 5) < .35 };
  });
}

/** How far one neighbour is through coming out at `t` seconds after the hour, the same each way: the walk to the window
 * (`walk`), the window opening (`open`) and the step out onto a balcony (`out`), each 0 to 1; undefined while indoors. */
export function neighbourStage(n: Neighbour, t: number): { walk: number; open: number; out: number } | undefined {
  const x = Math.min(t - n.appear, n.leave + TAIL - t), part = (from: number, span: number): number => Math.max(0, Math.min(1, (x - from) / span));
  return x < 0 ? undefined : { walk: part(0, STEP), open: part(STEP, OPEN), out: n.spot.balcony ? part(STEP + OPEN, OUT) : 0 };
}

/** One neighbour's pose `t` seconds after the hour, or undefined while indoors. */
export function neighbourPose(n: Neighbour, t: number, scale: number): StreetPose | undefined {
  const stage = neighbourStage(n, t);
  if (!stage) return undefined;
  // From the back of the room to the window, open it, then lean out over the sill or step out onto the balcony; and back.
  const { at, out: [ox, oz], balcony, head, wall, half, slide } = n.spot, side = slide ? half / 2 : 0;
  const door: [number, number, number] = balcony ? [wall[0] - ox * STAND_INSIDE, wall[1], wall[2] - oz * STAND_INSIDE] : at;
  const from = (1 - stage.walk) * .4 - (balcony ? 0 : SILL * stage.open), w = stage.out;
  const act: HomeAct = t < n.join || t > n.leave ? "window" : n.finale && t > n.leave - 12 ? "cheer" : n.act;
  // Inside a window, small enough that the head clears its top.
  const size = balcony ? scale : Math.min(scale, (head - .08) / ADULT), lean = !balcony && stage.open >= 1 && t <= n.leave;
  return { id: "applause." + n.spot.id, at: [door[0] + (at[0] - door[0]) * w - ox * from - oz * side, door[1] + (at[1] - door[1]) * w,
    door[2] + (at[2] - door[2]) * w - oz * from + ox * side], heading: n.spot.heading, mode: "walk", posture: "standing", moving: false,
  offstage: false, scale: size, windowLit: true, standsOn: n.spot.building, rest: { kind: "stand", act, ...(lean && { sill: STAND_INSIDE - SILL }) } };
}

// Whether something `size` units across at `at` shows on the canvas.
const onScreen = (camera: SceneCamera, at: Point, size: number): boolean => {
  const { x, y, depth } = camera.project(at), eye = camera.perspective;
  const m = size * (eye ? eye.focal / Math.max(eye.near, -depth) : camera.scale);
  return x > -m && x < camera.w + m && y > -m && y < camera.h + m;
};

/** The lit room behind an opened window (window-room.ts), standing on its storey's floor. */
const roomPose = (spot: WindowSpot): StreetPose => ({ id: "applause.room." + spot.id, at: [spot.wall[0] - spot.out[0] * .02, spot.wall[1], spot.wall[2] - spot.out[1] * .02],
  heading: spot.heading, mode: "cart", vehicleModel: spot.tight ? "window-room-narrow" : "window-room", parked: true, moving: false, offstage: false, posture: "standing", scale: 1, windowLit: true, standsOn: spot.building });

export interface StreetApplause {
  /** The neighbours out at their windows and the rooms behind them at local `minute` (after midnight), `elapsed` minutes
   * into the run, and the leaves of the windows the society's own `people` open at home (street-home-windows.ts). */
  poses(minute: number | undefined, elapsed: number, people?: readonly StreetPose[]): StreetPose[];
  /** The still props of the last frame posed: the lit rooms and every window leaf, outside the walkers and vehicles. */
  readonly props: readonly StreetPose[];
  /** The props drawn as instances by `build`, each built again only when it moves (street-prop-instances.ts), with the
   * home windows open where `cut` leaves their walls up (street-home-windows.ts wallsUp). Seen through `camera`, only
   * what shows on the canvas draws, and a neighbour's leaves only where they would draw a person near: farther off, the
   * open pane alone reads. */
  instances(build: (poses: readonly StreetPose[]) => TrafficInstance[], cut?: Cutaway, camera?: SceneCamera): TrafficInstance[];
  /** The figures of the scene mesh left out as of the last instances: an open home window's glass. */
  readonly shut: ReadonlySet<string>;
  readonly now: ApplauseNow | undefined;
}

// One night's applause: who comes out, from when to when, the room behind each (none at a landmark's shut glass), and
// the windows open now: who stands at them (`shown`) as of second `at`.
interface Night { key: string; people: Neighbour[]; from: number; to: number; rooms: (StreetPose | undefined)[]; open?: OpenWindows; at: number; shown: string }

/** The applause around a street scene's home, or one that never shows where no date, city or custom gives one. */
export function streetApplause(city: StreetScene, project: Society, scale: number): StreetApplause {
  const timeZone = city.mapCity ? cityById(city.mapCity).definition.timeZone : undefined, start = project.liveSession?.date;
  const houses = [...city.places.values()].filter((site) => site.kind === "house");
  let now: ApplauseNow | undefined, spots: WindowSpot[] | undefined, night: Night | undefined, props: StreetPose[] = [];
  let drawn: TrafficInstance[] | undefined, shut: ReadonlySet<string> = new Set(), leaves: StreetPose[] = [];
  const first = houses[0], centre: Point2 | undefined = first ? [first.building.x, first.building.z] : undefined;
  const home = city.mapCity ? homeWindows(project) : undefined, kept = propInstances();
  const opened = (minute: number | undefined, people?: readonly StreetPose[]): StreetPose[] =>
    home && people && minute !== undefined ? home.poses(people, minute * 60) : [];
  const applause: StreetApplause = {
    poses(minute, elapsed, people) {
      props = []; leaves = [];
      const out = neighbours(minute, elapsed);
      props.push(...opened(minute, people));
      drawn = undefined;
      return out;
    },
    get props() { return props.concat(leaves); },
    instances(build, cut, camera) {
      const up = home?.wallsUp(cut);
      shut = up?.shut ?? shut;
      const seen = (pose: StreetPose, size: number): boolean => !camera || !pose.at || onScreen(camera, pose.at, size);
      const near = leaves.filter((leaf) => seen(leaf, 1) && (!camera || !leaf.at || drawnNear(camera, leaf.at, 1)));
      drawn ??= kept(props.filter((prop) => seen(prop, 2)).concat(near, up?.props ?? []), build);
      return up?.people.length ? drawn.concat(build(up.people)) : drawn;
    },
    get shut() { return shut; },
    get now() { return now; },
  };
  const mapCity = city.mapCity, around = centre;
  return applause;
  function neighbours(minute: number | undefined, elapsed: number): StreetPose[] {
    now = undefined;
    if (!timeZone || !start || !around || !mapCity) return [];
    if (minute === undefined || !cityMapLoaded(mapCity)) return [];
    // The run's day: the minute it began, then whole days since.
    const day = Math.floor((((minute - elapsed) % 1440 + 1440) % 1440 + elapsed) / 1440);
    const occasion = applauseNear({ timeZone, city: mapCity }, sceneDate(start, day), minute, 2);
    if (!occasion) return [];
    if (!spots) {
      const homes: OpenedHome[] = houses.map((site) => ({ at: [site.building.x, site.building.z], floorY: site.building.frame?.levels[site.floor] ?? 0 }));
      spots = windowSpots(cityMapFor(mapCity, city.mapArea), around, REACH, homes);
    }
    const key = occasion.custom.id + "/" + day;
    if (night?.key !== key) {
      const people = neighboursFor(spots, occasion);
      night = { key, people, from: Math.min(...people.map((n) => n.appear)) - 2, to: Math.max(...people.map((n) => n.leave)) + TAIL + 2,
        rooms: people.map((n) => n.spot.shut ? undefined : roomPose(n.spot)), at: NaN, shown: "" };
    }
    const t = (minute - occasion.start) * 60;
    if (t < night.from || t > night.to) return [];
    const out: StreetPose[] = [], rooms: StreetPose[] = [], opened: StreetPose[] = [], present: WindowSpot[] = [];
    let clapping = 0, cheering = 0, pots = 0, shown = 0;
    for (const [i, n] of night.people.entries()) {
      const pose = neighbourPose(n, t, scale), room = night.rooms[i], stage = neighbourStage(n, t);
      if (!pose || !stage) continue;
      out.push(pose);
      // The pane is open (the room behind it shown) from the moment they reach it until it is shut again.
      if (stage.walk >= 1 && !n.spot.shut) {
        present.push(n.spot);
        shown += i;
        if (room) rooms.push(room);
        const { wall, out: side, half, sill: lo, head: hi, slide, building } = n.spot;
        opened.push(...windowLeaves(n.spot.id, { wall, out: side, half, lo, hi, slide, building }, stage.open));
      }
      const act = (pose["rest"] as { act: HomeAct }).act;
      if (act === "applaud") clapping++;
      else if (act === "cheer") cheering++;
      else if (act === "pots") pots++;
    }
    // A window opens while someone stands at it; the grid follows them a second at a time.
    const second = Math.floor(t), who = present.length + "/" + shown;
    if (second !== night.at && who !== night.shown || !night.open) {
      [night.at, night.shown] = [second, who];
      night.open = openWindowGrid(present, around, REACH, key + "/" + second, night.open?.bits);
    }
    now = { custom: occasion.custom.id, styles: occasion.custom.styles, clapping, cheering, pots, open: night.open,
      horn: occasion.custom.styles.includes("horns") && HORNS.some((h) => t >= h && t < h + 1.2) };
    props = rooms;
    leaves = opened;
    return out;
  }
}
