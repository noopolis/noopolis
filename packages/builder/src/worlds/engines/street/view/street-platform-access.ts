// Access to a mapped platform from the same treads drawn below its openings.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { analyzePlatformHole, platformStairRoute } from "../three/city-platform-openings.ts";
import { accessStep, boxAround, platformLanePoint, rideBox, riderOnFoot, type PathBox, type PlatformAccess, type PlatformRide } from "./street-platform-path.ts";

type Point = [number, number, number];

const distance = (a: Point, b: Point): number => Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);

function onDeck(cover: MapCover, a: Point, b: Point): boolean {
  const size = distance(a,b);
  const steps = Math.max(1, Math.ceil(size/.15));
  for (let i = 0; i <= steps; i++) {
    const t = i/steps, x = a[0]+(b[0]-a[0])*t, z = a[2]+(b[2]-a[2])*t;
    for (const [dx,dz] of [[.1,0],[-.1,0],[0,.1],[0,-.1]] as const)
      if (!inFootprint([x+dx,z+dz],cover.rings)) return false;
  }
  return true;
}

/** A flight from below up to a platform, and the ground between its top and the queue at a door. */
export interface PlatformFlight { steps: readonly Point[]; clear(a: Point, b: Point): boolean }

/** The mapped stairs of the platform a rider queues on, each lane on the rider's own side of the central handrail. */
export function mappedFlights(ride: PlatformRide, platforms: readonly MapCover[]): PlatformFlight[] {
  const queue = platformLanePoint(ride);
  const cover = platforms.find(({ box: [l,r,n,f], rings }) => queue[0] >= l && queue[0] <= r && queue[2] >= n && queue[2] <= f && inFootprint([queue[0],queue[2]], rings));
  return (cover?.rings.slice(1) ?? []).flatMap(ring => {
    const hole = analyzePlatformHole(ring);
    if (!cover || !hole || hole.kind !== "stair") return [];
    return [1,-1].map(sign => ({ steps: platformStairRoute(hole, queue[1], sign*(ride.boarding ? 1 : -1)*Math.min(.34,hole.width*.24)),
      clear: (a: Point, b: Point) => onDeck(cover,a,b) }));
  });
}

export function platformAccess(ride: PlatformRide, flights: readonly PlatformFlight[], before: number, after: number, reserved: PlatformAccess[], rides: PlatformRide[]): PlatformAccess | undefined {
  const queue = platformLanePoint(ride), d = ride.door;
  let best: PlatformAccess | undefined;
  const neighbours = rides.filter(r => r !== ride && Math.hypot(r.door.origin[0]!-queue[0],r.door.origin[2]!-queue[2]) < 22)
    .map((r): Neighbour => ({ ride: r, box: rideBox(r), stairs: r.access && boxAround(r.access.points) }));
  for (const { steps, clear } of flights) {
    const lip = steps.at(-1);
    if (!lip || Math.hypot(lip[0]-queue[0],lip[2]-queue[2]) > 25) continue;
    const climb = steps.reduce((sum,p,i) => sum + (i ? distance(p,steps[i-1]!) : 0), 0);
    if (best && best.length <= climb + distance(lip,queue) - 1e-6) continue; // No way over the deck is shorter than the straight one.
    const c = Math.cos(d.heading), s = Math.sin(d.heading);
    const along = (lip[0]-queue[0])*c + (lip[2]-queue[2])*s;
    const corner: Point = [queue[0]+along*c,queue[1],queue[2]+along*s];
    const deck = clear(lip,queue) ? [queue] : clear(lip,corner) && clear(corner,queue) ? [corner,queue] : undefined;
    if (!deck) continue;
    const points = [...steps, ...deck];
    const length = points.reduce((sum,p,i) => sum + (i ? distance(p,points[i-1]!) : 0), 0);
    if (best && best.length <= length) continue;
    if (!ride.boarding) points.reverse();
    const way = boxAround(points), met = neighbours.filter(n => touch(way,n.box) || (n.stairs && touch(way,n.stairs)));
    for (let delay = 0; delay < (ride.boarding ? 3 : 8); delay += .65) {
      const start = (ride.boarding ? -before + .12 : after) + delay;
      const available = ride.start/(ride.secondsScale ?? 1) - start - .25;
      const speed = ride.boarding ? Math.max(1.35/CITY_UNIT,length/Math.max(.1,available)) : 1.28/CITY_UNIT;
      if (speed*CITY_UNIT > 1.95) continue;
      const access = { points, length, speed, start };
      if (reserved.some(other => meetOnStairs(access, other)) || crossesQueue(access,met)) continue;
      best = access; break;
    }
  }
  if (best) reserved.push(best);
  return best;
}

function meetOnStairs(a: PlatformAccess, b: PlatformAccess): boolean {
  const end = Math.min(a.start + a.length/a.speed, b.start + b.length/b.speed);
  for (let time = Math.max(a.start, b.start); time <= end; time += .10) {
    const p = accessStep(a,time)?.at, q = accessStep(b,time)?.at;
    if (p && q && Math.abs(p[1]-q[1]) < .5 && Math.hypot(p[0]-q[0],p[2]-q[2]) < .68/CITY_UNIT) return true;
  }
  return false;
}

// Another rider and the boxes around the ways that one can take.
interface Neighbour { ride: PlatformRide; box: PathBox; stairs: PathBox | undefined }
const APART = .70/CITY_UNIT, STOREY = .4;

const touch = (a: PathBox, b: PathBox): boolean => a[0] < b[1]+APART+1e-6 && a[1] > b[0]-APART-1e-6
  && a[2] < b[3]+STOREY+1e-6 && a[3] > b[2]-STOREY-1e-6 && a[4] < b[5]+APART+1e-6 && a[5] > b[4]-APART-1e-6;
const near = ([x,y,z]: Point, [west,east,low,high,north,south]: PathBox): boolean =>
  x > west-APART-1e-6 && x < east+APART+1e-6 && z > north-APART-1e-6 && z < south+APART+1e-6 && y > low-STOREY-1e-6 && y < high+STOREY+1e-6;

function crossesQueue(access: PlatformAccess, others: readonly Neighbour[]): boolean {
  const end = access.start + access.length/access.speed;
  for (let time = access.start; time <= end; time += .12) {
    const at = accessStep(access,time)?.at;
    if (!at) continue;
    for (const { ride, box, stairs } of others) {
      // Most of them never come near this place: the exact one is asked only of those who can.
      if (!near(at,box) && !(stairs && near(at,stairs))) continue;
      const p = riderOnFoot(ride,time);
      if (p && Math.abs(p[1]-at[1]) < STOREY && Math.hypot(p[0]-at[0],p[2]-at[2]) < APART) return true;
    }
  }
  return false;
}
