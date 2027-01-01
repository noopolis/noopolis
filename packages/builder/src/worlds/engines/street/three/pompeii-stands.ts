// The spectators of the Amphitheatre as they are drawn: the few nearest the eye as people in full, those behind them as
// one joined model each, all others as figures of a few faces. Thousands of people are so three or four dozen draws.
// Nothing is made for a block of seats out of view, behind the outer wall, or too far off to see.
import { periodCrowdOutfit } from "@noopolis/model";
import { robotSeatHeight, walkPhaseFromDistance, type SceneCamera } from "../../../shared/layout/index.ts";
import { crowdBody, crowdFigure, crowdLook, crowdSpeck, headBasket, type CrowdAct, type CrowdLook, type TrafficItem } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { AMPHITHEATRE_CROWD } from "../layout/pompeii-amphitheatre-life.ts";
import { spectatorId, type AmphitheatreSeat } from "../layout/pompeii-amphitheatre-seats.ts";
import { spectatorsAt, type Spectator, type SeatBlock, type StandsPart } from "../layout/pompeii-amphitheatre-stands.ts";
import { movingPose, type VenueShellOf } from "../layout/pompeii-venue-crowd.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import type { NightPose } from "../layout/red-window-figures.ts";

/** Pixels a metre covers where a person is drawn in full, as a joined model, or at all; and how many of the first two. */
const FULL_PX = 95, JOINED_PX = 24, SEEN_PX = 2.2, SPECK_PX = 7, FULL_MAX = 36, JOINED_MAX = 420;
/** Milliseconds a frame may spend on clothes and models not made yet; one model is made in any case, so no crowd waits. */
const MAKE_MS = 6;

export interface DrawnStands { readonly poses: readonly NightPose[]; readonly items: readonly TrafficItem[] }
const none: DrawnStands = { poses: [], items: [] };
const looks = new WeakMap<StandsSeat, CrowdLook>(), figures = [new WeakMap<StandsSeat, TrafficItem>(), new WeakMap<StandsSeat, TrafficItem>()] as const;

/** The figures of a block of seats seen from afar, kept for a moment of the clock. */
const kept = new WeakMap<object, { readonly moment: number; readonly speck: boolean; readonly items: readonly TrafficItem[] }>();

/** Is a wall between the eye and a point of the stands? */
export type Hidden = (x: number, y: number, z: number) => boolean;

/** The spectators of the Amphitheatre of Pompeii. */
export function drawnStands(map: CityMap, minute: number, camera: SceneCamera, hides: (shell: VenueShellOf) => Hidden): DrawnStands {
  const b = map.city === "pompeii" ? venueBuilding(map, AMPHITHEATRE) : undefined;
  return b ? drawStands({ venue: AMPHITHEATRE, idOf: spectatorId, people: (emit, view) => { spectatorsAt(map, b, minute, emit, undefined, view); } }, camera, hides(AMPHITHEATRE_CROWD.shell(map, b))) : none;
}

/** A place in the stands of any building, as far as its drawing needs it. */
export type StandsSeat = Pick<AmphitheatreSeat, "bay" | "row" | "step">;
type Emit<S> = (person: Spectator, seat: S) => void;
/** One building's house at one minute: who is there, for the parts of it that `view` asks for, and what each is called. */
export interface Stands<S extends StandsSeat> {
  readonly venue: string;
  /** So many people that those of a few pixels are drawn with the fewest faces. */
  readonly specks?: boolean;
  idOf(seat: S): string;
  people(emit: Emit<S>, view: { sees(part: StandsPart): boolean; seesPoint(x: number, y: number, z: number): boolean; whole(block: Pick<SeatBlock, "at" | "radius" | "corners">, moment: number, people: (emit: Emit<S>) => void): boolean }): void;
}

export function drawStands<S extends StandsSeat>(stands: Stands<S>, camera: SceneCamera, hidden: Hidden): DrawnStands {
  const eye = camera.perspective, { front, right, down, w, h } = camera;
  // A part of the crowd that is too far off or beside the picture is not worked out at all.
  const sees = ({ at: [x, y, z], radius }: StandsPart): boolean => {
    if (!eye) { const p = camera.project([x, y, z]), pad = radius * camera.scale; return camera.scale >= SEEN_PX * M && p.x > -pad && p.y > -pad && p.x < w + pad && p.y < h + pad; }
    const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, far = Math.hypot(dx, dy, dz);
    if (far <= radius) return true;
    if (eye.focal / (far - radius) < SEEN_PX * M) return false;
    const depth = -(dx * front[0] + dy * front[1] + dz * front[2]), beside = (along: number, half: number): boolean => (Math.abs(along) * eye.focal - depth * half) / Math.hypot(eye.focal, half) > radius;
    return depth > -radius && !beside(dx * right[0] + dy * right[1] + dz * right[2], w / 2) && !beside(dx * down[0] + dy * down[1] + dz * down[2], h / 2);
  };
  // Straight to the screen, without an object for each of thousands: a parallel view, or a real eye.
  const seen = (x: number, y: number, z: number): number => {
    if (!eye) {
      const p = camera.project([x, y, z]), pad = 1.2 * camera.scale;
      return p.x > -pad && p.y > -pad && p.x < w + pad && p.y < h + pad ? camera.scale / M : 0;
    }
    const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, depth = -(dx * front[0] + dy * front[1] + dz * front[2]);
    if (depth < -0.6) return 0;
    const k = eye.focal / Math.max(eye.near, depth), sx = (dx * right[0] + dy * right[1] + dz * right[2]) * k, sy = (dx * down[0] + dy * down[1] + dz * down[2]) * k, pad = 1.2 * k;
    return Math.abs(sx) < w / 2 + pad && Math.abs(sy) < h / 2 + pad ? eye.focal / Math.max(eye.near, Math.sqrt(dx * dx + dy * dy + dz * dz)) / M : 0;
  };
  const speck = (px: number): boolean => !!stands.specks && px < SPECK_PX;
  // The nearest first: what cannot be made in this frame's time comes in the next, and a model like it stands in.
  const until = performance.now() + MAKE_MS, items: TrafficItem[] = [], poses: NightPose[] = [];
  // Those who keep their place in a block of figures of a few faces are one list, made again once a moment.
  const whole = (block: Pick<SeatBlock, "at" | "radius" | "corners">, moment: number, people: (emit: Emit<S>) => void): boolean => {
    const [x, y, z] = block.at, far = eye ? Math.hypot(x - eye.eye[0]!, y - eye.eye[1]!, z - eye.eye[2]!) : 0;
    if (eye ? far <= block.radius || eye.focal / (far - block.radius) >= JOINED_PX * M || eye.focal / (far + block.radius) < SEEN_PX * M : camera.scale >= JOINED_PX * M || camera.scale < SEEN_PX * M) return false;
    const behind = block.corners.filter((p) => hidden(p[0], p[1], p[2])).length;
    if (behind) return behind === block.corners.length;
    const small = speck(eye ? eye.focal / Math.max(eye.near, far) / M : camera.scale / M);
    let list = kept.get(block);
    if (list?.moment !== moment || list.speck !== small) {
      const made: TrafficItem[] = [];
      let all = true;
      people((person, seat) => {
        const look = looks.get(seat) ?? (performance.now() < until ? lookOf(seat, stands.idOf) : undefined);
        if (look) made.push(figureOf(person, seat, look, small)); else all = false;
      });
      list = { moment, speck: small, items: made };
      if (all) kept.set(block, list);
    }
    for (const item of list.items) items.push(item);
    return true;
  };
  const close: { person: Spectator; seat: S; px: number }[] = [], distant: [Spectator, S, small: boolean][] = [];
  const show = (person: Spectator, item: TrafficItem): void => {
    items.push(item);
    if (person.sells) items.push(basketOf(person, item.scale));
  };
  stands.people((person, seat) => {
    const [x, y, z] = person.at, px = seen(x, y, z);
    if (px < SEEN_PX || (person.walled && hidden(x, y, z))) return;
    if (px >= JOINED_PX) { close.push({ person, seat, px }); return; }
    const look = looks.get(seat);
    if (look) show(person, figureOf(person, seat, look, speck(px))); else distant.push([person, seat, speck(px)]);
  }, { sees, seesPoint: (x, y, z) => seen(x, y, z) >= SEEN_PX, whole });
  let made = 0;
  const ready = (): boolean => made++ === 0 || performance.now() < until;
  close.sort((p, q) => q.px - p.px).forEach(({ person, seat, px }, i) => {
    const look = lookOf(seat, stands.idOf);
    if (i < FULL_MAX && px >= FULL_PX) {
      poses.push({ ...movingPose({ ...person, id: stands.idOf(seat) }), venue: stands.venue });
      if (person.sells) items.push(basketOf(person, PEOPLE_SCALE * look.scale));
    } else show(person, (i < FULL_MAX + JOINED_MAX ? joinedOf(person, seat, look, ready) : undefined) ?? figureOf(person, seat, look));
  });
  // Going through a full house may use up the time of this frame: some are dressed in any case, so nobody stays away for good.
  const late = Math.max(until, performance.now() + MAKE_MS / 2);
  for (const [i, [person, seat, small]] of distant.entries()) {
    if (i && performance.now() >= late) break;
    show(person, figureOf(person, seat, lookOf(seat, stands.idOf), small));
  }
  return { poses, items };
}

/** What the person on a seat wears; made once, which takes some time for thousands. */
export function lookOf<S extends StandsSeat>(seat: S, idOf: (seat: S) => string): CrowdLook {
  let look = looks.get(seat);
  if (!look) { const id = idOf(seat); looks.set(seat, (look = crowdLook(id, periodCrowdOutfit(id)))); }
  return look;
}

const actOf = (person: Spectator): CrowdAct => (person.activity === "cheer" || person.activity === "applaud" ? person.activity : undefined);
/** Where a model stands: a seated one is held by its hips. */
const footOf = ({ at: [x, y, z], posture }: Spectator): readonly number[] => [x, posture === "seated" ? y - robotSeatHeight * PEOPLE_SCALE : y, z];

function strideOf(person: Spectator, scale: number): readonly [number, number] | undefined {
  if (person.stride === undefined) return undefined;
  const phase = walkPhaseFromDistance(person.stride, scale);
  return [Math.sin(phase), Math.cos(phase)];
}

function figureOf(person: Spectator, seat: StandsSeat, look: CrowdLook, small = false): TrafficItem {
  const seated = person.posture === "seated", known = figures[small ? 1 : 0], kept = seated ? known.get(seat) : undefined;
  if (kept) return kept;
  const scale = PEOPLE_SCALE * look.scale, item: TrafficItem = { mesh: (small ? crowdSpeck : crowdFigure)(seated ? "seated" : "standing", actOf(person)), at: footOf(person), scale,
    turn: [Math.cos(person.heading), Math.sin(person.heading)], step: strideOf(person, scale)?.[0] ?? 0, ink: look.ink, palette: look.palette, ...((person.alpha ?? 1) < 1 && { alpha: person.alpha }) };
  if (seated) known.set(seat, item);
  return item;
}

const plain: readonly number[] = [1, 1, 1];
/** What a seller carries, over the head they are drawn with at any distance. */
export function basketOf(person: Spectator, scale: number): TrafficItem {
  return { mesh: headBasket(), at: footOf(person), scale, turn: [Math.cos(person.heading), Math.sin(person.heading)], step: 0, ink: plain,
    ...((person.alpha ?? 1) < 1 && { alpha: person.alpha }) };
}

function joinedOf(person: Spectator, seat: StandsSeat, look: CrowdLook, ready: () => boolean): TrafficItem | undefined {
  const seated = person.posture === "seated", body = crowdBody(look, seated ? "seated" : "standing", person.index * 7 + seat.bay, seat.step, ready);
  if (!body) return undefined;
  const scale = PEOPLE_SCALE * body.scale, stride = strideOf(person, scale), pose = body.pose(person.index * 3 + seat.row, { act: actOf(person), stride });
  return { mesh: body.mesh, at: footOf(person), scale, turn: [Math.cos(person.heading), Math.sin(person.heading)], step: pose ? 0 : (stride?.[0] ?? 0), ink: look.ink, palette: look.palette,
    ...(pose && { pose }), ...((person.alpha ?? 1) < 1 && { alpha: person.alpha }) };
}
