// The spectators of the Amphitheatre as they are drawn: the few nearest the eye as people in full, those behind them as
// one joined model each, all others as figures of a few faces. Thousands of people are so three or four dozen draws.
// Nothing is made for a block of seats out of view, behind the outer wall, or too far off to see.
import { periodCrowdOutfit } from "@noopolis/model";
import { robotSeatHeight, walkPhaseFromDistance, type SceneCamera } from "../../../shared/layout/index.ts";
import { crowdBody, crowdFigure, crowdLook, headBasket, type CrowdAct, type CrowdLook, type TrafficItem } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { AMPHITHEATRE_CROWD } from "../layout/pompeii-amphitheatre-life.ts";
import { spectatorId, type AmphitheatreSeat } from "../layout/pompeii-amphitheatre-seats.ts";
import { spectatorsAt, type Spectator } from "../layout/pompeii-amphitheatre-stands.ts";
import { movingPose } from "../layout/pompeii-venue-crowd.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import type { NightPose } from "../layout/red-window-figures.ts";

/** Pixels a metre covers where a person is drawn in full, as a joined model, or at all; and how many of the first two. */
const FULL_PX = 95, JOINED_PX = 24, SEEN_PX = 2.2, FULL_MAX = 36, JOINED_MAX = 420;
/** Milliseconds a frame may spend on clothes and models not made yet; one model is made in any case, so no crowd waits. */
const MAKE_MS = 6;

export interface DrawnStands { readonly poses: readonly NightPose[]; readonly items: readonly TrafficItem[] }
const none: DrawnStands = { poses: [], items: [] };
const looks = new WeakMap<AmphitheatreSeat, CrowdLook>(), figures = new WeakMap<AmphitheatreSeat, TrafficItem>();

/** Is a wall between the eye and a point of the stands? */
export type Hidden = (x: number, y: number, z: number) => boolean;

export function drawnStands(map: CityMap, minute: number, camera: SceneCamera, hides: (shell: ReturnType<typeof AMPHITHEATRE_CROWD.shell>) => Hidden): DrawnStands {
  const b = map.city === "pompeii" ? venueBuilding(map, AMPHITHEATRE) : undefined;
  if (!b) return none;
  const eye = camera.perspective, shell = AMPHITHEATRE_CROWD.shell(map, b), hidden = hides(shell), { front, right, down, w, h } = camera;
  if ((eye ? eye.focal / Math.max(eye.near, Math.hypot(eye.eye[0]! - shell[0], eye.eye[2]! - shell[1]) - shell[2]) : camera.scale) < SEEN_PX * M) return none;
  // Straight to the screen, without an object for each of thousands: a parallel view, or a real eye.
  const seen = (x: number, y: number, z: number): number => {
    if (!eye) {
      const p = camera.project([x, y, z]), pad = 1.2 * camera.scale;
      return p.x > -pad && p.y > -pad && p.x < w + pad && p.y < h + pad ? camera.scale / M : 0;
    }
    const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, depth = -(dx * front[0] + dy * front[1] + dz * front[2]);
    if (depth < -0.6) return 0;
    const k = eye.focal / Math.max(eye.near, depth), sx = (dx * right[0] + dy * right[1] + dz * right[2]) * k, sy = (dx * down[0] + dy * down[1] + dz * down[2]) * k, pad = 1.2 * k;
    return Math.abs(sx) < w / 2 + pad && Math.abs(sy) < h / 2 + pad ? eye.focal / Math.max(eye.near, Math.hypot(dx, dy, dz)) / M : 0;
  };
  const close: { person: Spectator; seat: AmphitheatreSeat; px: number }[] = [], distant: [Spectator, AmphitheatreSeat][] = [], items: TrafficItem[] = [], poses: NightPose[] = [];
  spectatorsAt(map, b, minute, (person, seat) => {
    const [x, y, z] = person.at, px = seen(x, y, z);
    if (px < SEEN_PX || (person.walled && hidden(x, y, z))) return;
    if (px >= JOINED_PX) close.push({ person, seat, px }); else distant.push([person, seat]);
  });
  const show = (person: Spectator, item: TrafficItem): void => {
    items.push(item);
    if (person.sells) items.push(basketOf(person, item.scale));
  };
  // The nearest first: what cannot be made in this frame's time comes in the next, and a model like it stands in.
  const until = performance.now() + MAKE_MS;
  let made = 0;
  const ready = (): boolean => made++ === 0 || performance.now() < until;
  close.sort((p, q) => q.px - p.px).forEach(({ person, seat, px }, i) => {
    const look = lookOf(seat);
    if (i < FULL_MAX && px >= FULL_PX) {
      poses.push({ ...movingPose({ ...person, id: spectatorId(seat) }), venue: AMPHITHEATRE });
      if (person.sells) items.push(basketOf(person, PEOPLE_SCALE * look.scale));
    } else show(person, (i < FULL_MAX + JOINED_MAX ? joinedOf(person, seat, look, ready) : undefined) ?? figureOf(person, seat, look));
  });
  for (const [person, seat] of distant) {
    const look = looks.get(seat) ?? (performance.now() < until ? lookOf(seat) : undefined);
    if (look) show(person, figureOf(person, seat, look));
  }
  return { poses, items };
}

function lookOf(seat: AmphitheatreSeat): CrowdLook {
  let look = looks.get(seat);
  if (!look) { const id = spectatorId(seat); looks.set(seat, (look = crowdLook(id, periodCrowdOutfit(id)))); }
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

function figureOf(person: Spectator, seat: AmphitheatreSeat, look: CrowdLook): TrafficItem {
  const seated = person.posture === "seated", kept = seated ? figures.get(seat) : undefined;
  if (kept) return kept;
  const scale = PEOPLE_SCALE * look.scale, item: TrafficItem = { mesh: crowdFigure(seated ? "seated" : "standing", actOf(person)), at: footOf(person), scale,
    turn: [Math.cos(person.heading), Math.sin(person.heading)], step: strideOf(person, scale)?.[0] ?? 0, ink: look.ink, palette: look.palette, ...((person.alpha ?? 1) < 1 && { alpha: person.alpha }) };
  if (seated) figures.set(seat, item);
  return item;
}

const plain: readonly number[] = [1, 1, 1];
/** What a seller carries, over the head they are drawn with at any distance. */
function basketOf(person: Spectator, scale: number): TrafficItem {
  return { mesh: headBasket(), at: footOf(person), scale, turn: [Math.cos(person.heading), Math.sin(person.heading)], step: 0, ink: plain,
    ...((person.alpha ?? 1) < 1 && { alpha: person.alpha }) };
}

function joinedOf(person: Spectator, seat: AmphitheatreSeat, look: CrowdLook, ready: () => boolean): TrafficItem | undefined {
  const seated = person.posture === "seated", body = crowdBody(look, seated ? "seated" : "standing", person.index * 7 + seat.bay, seat.step, ready);
  if (!body) return undefined;
  const scale = PEOPLE_SCALE * body.scale, stride = strideOf(person, scale), pose = body.pose(person.index * 3 + seat.row, { act: actOf(person), stride });
  return { mesh: body.mesh, at: footOf(person), scale, turn: [Math.cos(person.heading), Math.sin(person.heading)], step: pose ? 0 : (stride?.[0] ?? 0), ink: look.ink, palette: look.palette,
    ...(pose && { pose }), ...((person.alpha ?? 1) < 1 && { alpha: person.alpha }) };
}
