// Keeps a venue's people out of each other's way. A walker keeps a body's width from anyone standing still, so a
// member of staff who would walk out past another (a line behind one counter, sharing its aisle) is moved where each
// walks straight out instead (plan-standing.ts), and no guest place stays on a member of staff's way out. A stationary
// body (a robot built into its counter) never walks out, so it needs no way of its own; the others walk round it.
import type { GuestPlace } from "./indoor-walk.ts";
import type { InteriorSeat } from "./interior-types.ts";
import { clearSeats } from "./plan-standing.ts";
import type { RoomWalk, Spot } from "./plan-standing.ts";

const CLEAR = .7;

// The way out of a seat as indoor-walk.ts takes it: sideways to its aisle, along it to the strip in from the door,
// along that to the door.
function wayOut({ x, z, aisleX }: InteriorSeat, { door: [dx, dz], apron }: RoomWalk): Spot[] {
  const strip = dz - Math.sign(dz - z) * Math.min(apron, Math.abs(dz - z));
  return [[x, z], [aisleX, z], [aisleX, strip], [dx, strip], [dx, dz]];
}

function gap([px, pz]: Spot, path: readonly Spot[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1]!, [bx, bz] = path[i]!, dx = bx - ax, dz = bz - az, length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / length)) : 0;
    best = Math.min(best, Math.hypot(px - ax - t * dx, pz - az - t * dz));
  }
  return best;
}

/** A venue room's seats and guest places with every standing member of staff free to walk out: `x` is the room's
 * middle, `w` its width and `back` its back wall, in the walk's metres. */
export function clearWays(seats: InteriorSeat[], guests: GuestPlace[], walk: RoomWalk, x: number, w: number, back: number):
  { seats: InteriorSeat[]; guests: GuestPlace[] } {
  const standing = seats.filter((seat) => !seat.seated), walkers = standing.filter((seat) => seat.p.stationary !== true);
  const blocked = walkers.some((seat) => standing.some((other) => other !== seat && gap([other.x, other.z], wayOut(seat, walk)) < CLEAR));
  // clearSeats lays a room out about its middle, so the room is moved there and back.
  const moved = blocked ? clearSeats(standing.map((seat) => ({ ...seat, x: seat.x - x, aisleX: seat.aisleX - x })), w, back,
    { door: [walk.door[0] - x, walk.door[1]], apron: walk.apron }).map((seat) => ({ ...seat, x: seat.x + x, aisleX: seat.aisleX + x,
    at: [seat.x + x, seat.at[1], seat.z] as InteriorSeat["at"] })) : standing;
  const ways = moved.filter((seat) => seat.p.stationary !== true).map((seat) => wayOut(seat, walk));
  return {
    seats: seats.map((seat) => seat.seated ? seat : moved[standing.indexOf(seat)]!),
    guests: guests.filter(({ at: [gx = 0, , gz = 0] }) => ways.every((way) => gap([gx, gz], way) >= CLEAR)),
  };
}
