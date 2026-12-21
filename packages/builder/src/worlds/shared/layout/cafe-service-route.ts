// Where a counter cafe's service happens, from the anchors its staff and guests stand at: the staff line behind the
// counter runs from the maker to the runner (plan-furnish-cafe.ts puts them at its two ends), the pass is on the
// counter at the maker's side away from the machine, the till near the runner's end. At a table the runner stands
// where the guest's place says one serving it stands, on the tray lane at the table's open side, facing the table;
// beside a guest with no such place it stops half a metre short. The runner leaves the counter by its own post,
// where the room's aisle starts.
import type { Placed } from "./live-anchor-types.ts";
import type { Point3 } from "./interior-types.ts";
import type { WalkPoint } from "./indoor-walk.ts";
import type { ServiceSetup, ServiceSpot, ServiceWalk } from "./cafe-service.ts";
import { FLOOR } from "./furniture.ts";
import { MODEL_PER_METRE } from "./vehicle-sizes.ts";
import { BAR, CHAIR_OUT, STAFF_TO_COUNTER } from "./plan-furnish-cafe.ts";

// Metres in the cafe's plan: along the staff line from the maker, out over the counter, up from the floor's top (an
// anchor stands on the slab's base, `FLOOR` below it).
const PASS_ALONG = BAR.pass, PICK_ALONG = .98, TILL_BACK = .43, OVER_COUNTER = STAFF_TO_COUNTER - .21, TABLE_STOP = .5, CUP_REACH = .33, COUNTER_REACH = .44;

export interface CafeService extends ServiceSetup {
  /** The way the staff face across the counter, toward the room, and where the maker stands on the floor. */
  front: number; maker: Point3;
  /** Where a cup stands on the pass and before a guest; where the till stands. */
  passCup: Point3; till: Point3; tableCup(guest: string): Point3 | undefined;
}

const along = (from: Point3, x: number, z: number, y = 0): Point3 => [from[0] + x, from[1] + y, from[2] + z];

function straight(from: Point3, to: Point3): ServiceWalk {
  const dx = to[0] - from[0], dz = to[2] - from[2], length = Math.hypot(dx, dz), heading = Math.atan2(dz, dx);
  return { length, at: (d) => {
    const t = length ? Math.min(1, Math.max(0, d / length)) : 1;
    return { at: [from[0] + dx * t, from[1] + (to[1] - from[1]) * t, from[2] + dz * t], heading };
  } };
}

function reversed(walk: ServiceWalk): ServiceWalk {
  return { length: walk.length, at: (d) => {
    const pose = walk.at(walk.length - d);
    return { at: pose.at, heading: pose.heading + Math.PI };
  } };
}

function chain(...walks: ServiceWalk[]): ServiceWalk {
  const length = walks.reduce((sum, walk) => sum + walk.length, 0);
  return { length, at: (d) => {
    let left = d;
    for (const walk of walks) { if (left <= walk.length) return walk.at(left); left -= walk.length; }
    const last = walks.at(-1)!;
    return last.at(last.length);
  } };
}

/**
 * The service of a cafe whose `maker` stays at the counter and whose `runner` walks the room, both standing at their
 * anchors behind it; `room` is any guest's place, on the counter's front side; `guest` gives a guest's anchor (kept
 * while its cup is out), `pace` the runner's walk in metres a second. Undefined when the runner cannot walk the room
 * (no indoor router) or the two stand on the same spot.
 */
export function cafeService(maker: Placed, runner: Placed, room: Point3, guest: (id: string) => Placed | undefined, pace: number): CafeService | undefined {
  const indoor = runner.indoor, scale = runner.interiorScale ?? 1, m = scale * MODEL_PER_METRE, y = runner.at[1] + FLOOR * scale, post: Point3 = [runner.at[0], y, runner.at[2]];
  const ux = post[0] - maker.at[0], uz = post[2] - maker.at[2], span = Math.hypot(ux, uz);
  if (!indoor || span < .01) return undefined;
  const u = [ux / span, uz / span] as const, side = Math.sign(-u[1] * (room[0] - maker.at[0]) + u[0] * (room[2] - maker.at[2])) || 1;
  const f = [-u[1] * side, u[0] * side] as const, front = Math.atan2(f[1], f[0]);
  const on = (from: Point3, back: number, over: number, up: number): Point3 =>
    along(from, (u[0] * back + f[0] * over) * m, (u[1] * back + f[1] * over) * m, up * m + y - from[1]);
  const pick = on(maker.at, PICK_ALONG, 0, 0), tillStand = on(post, -TILL_BACK, 0, 0);
  const ways = new Map<string, ServiceWalk>();
  // The walk by the room's aisles from the runner's post to `to`, `short` of its end.
  const walkTo = (to: WalkPoint, short: number): ServiceWalk => {
    const route = indoor(runner, to), full = route.legs?.reduce((sum, leg) => sum + leg.span, 0) ?? 0, length = Math.max(0, full - short);
    return { length, at: (d) => {
      const pose = route(full ? Math.min(d, length) / full : 1, scale);
      return { at: [pose.at[0], y, pose.at[2]], heading: pose.heading };
    } };
  };
  const toTable = (id: string): ServiceWalk => {
    let walk = ways.get(id);
    const seat = guest(id);
    if (walk || !seat) return walk ?? straight(post, post);
    if (!seat.serve) walk = walkTo(seat, TABLE_STOP * m);
    else {
      const h = seat.heading ?? 0, there = walkTo(seat.serve, 0), stand = there.at(there.length).at;
      const facing = Math.atan2(seat.at[2] + Math.sin(h) * CHAIR_OUT * m - stand[2], seat.at[0] + Math.cos(h) * CHAIR_OUT * m - stand[0]);
      walk = { length: there.length, at: (d) => d >= there.length ? { ...there.at(d), heading: facing } : there.at(d) };
    }
    ways.set(id, walk);
    return walk;
  };
  const spotWalk = (spot: Exclude<ServiceSpot, "post">): ServiceWalk =>
    spot === "pass" ? straight(post, pick) : spot === "till" ? straight(post, tillStand) : toTable(spot.guest);
  return {
    speed: pace * m, front, maker: on(maker.at, 0, 0, 0),
    route(from, to) {
      const out = to === "post" ? undefined : spotWalk(to), back = from === "post" ? undefined : reversed(spotWalk(from));
      const walk = back && out ? chain(back, out) : back ?? out ?? straight(post, post);
      // A stop at the counter turns to face it; a stop at a table faces the guest.
      if (to === "post" || typeof to !== "string") return walk;
      return { length: walk.length, at: (d) => d >= walk.length ? { ...walk.at(d), heading: front } : walk.at(d) };
    },
    passCup: on(maker.at, PASS_ALONG, OVER_COUNTER, BAR.work),
    till: on(post, -TILL_BACK, OVER_COUNTER, BAR.work),
    tableCup(id) {
      const seat = guest(id);
      if (!seat) return undefined;
      // A seated guest's cup stands on its table; one standing at the counter has it on the counter top before it.
      const h = seat.heading ?? 0, seated = seat.posture === "seated", reach = (seated ? CUP_REACH : COUNTER_REACH) * m;
      return [seat.at[0] + Math.cos(h) * reach, y + (seated ? BAR.table : BAR.customer) * m, seat.at[2] + Math.sin(h) * reach];
    },
  };
}
