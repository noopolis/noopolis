// The full house of the Colosseum for an eye so far off that a person is a few pixels tall: everybody on their seat in one
// model. Nearer, and while people come and go, each is drawn alone (pompeii-stands.ts); that costs time in every frame.
import { citySolids, robotSeatHeight } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh, type CrowdLook } from "../../../shared/three/index.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import type { ColosseumSeat } from "../layout/colosseum-crowd.ts";
import type { Point3 } from "../layout/street-path-types.ts";

const hexOf = (rgb: number): string => "#" + rgb.toString(16).padStart(6, "0");
const inkOf = (ink: readonly number[]): string => hexOf(ink.slice(0, 3).reduce((n, part) => n * 256 + Math.round(part * 255), 0));

/** Heights in a person's own measure, as `crowdSpeck` has them. */
const LOW = robotSeatHeight / 1.17, HIP = LOW + .06, NECK = HIP + .33, ROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const, HEAD = [[1, 0], [-.5, .87], [-.5, -.87]] as const;

export function drawColosseumHouse(seats: readonly ColosseumSeat[], lookOf: (seat: ColosseumSeat) => CrowdLook): CityMesh {
  const m = citySolids();
  for (const seat of seats) {
    const { ink, palette, scale } = lookOf(seat), s = PEOPLE_SCALE * scale, [x, y, z] = seat.at, foot = y - robotSeatHeight * PEOPLE_SCALE, c = Math.cos(seat.heading), n = Math.sin(seat.heading);
    const p = (a: number, h: number, b: number): Point3 => [x + (a * c - b * n) * s, foot + h * s, z + (a * n + b * c) * s];
    const dress = inkOf(ink), skin = hexOf(palette[0]!), hair = hexOf(palette[1]!), legs = hexOf(palette[5]!);
    const tier = (h0: number, [a0, b0]: readonly [number, number], h1: number, [a1, b1]: readonly [number, number], paint: string, sides: readonly (readonly [number, number])[] = HEAD): void => {
      sides.forEach(([u, v], i) => { const [q, r] = sides[(i + 1) % sides.length]!; m.face([p(u * a0, h0, v * b0), p(q * a0, h0, r * b0), p(q * a1, h1, r * b1), p(u * a1, h1, v * b1)], paint, i % 3 ? .84 : .96); });
    };
    tier(LOW, [.11, .13], NECK, [.075, .15], dress, ROUND);
    tier(NECK, [.06, .06], NECK + .11, [.07, .065], skin);
    tier(NECK + .1, [.078, .073], NECK + .185, [.03, .03], hair);
    m.face([p(.02, HIP + .035, -.1), p(.27, HIP + .03, -.1), p(.27, HIP + .03, .1), p(.02, HIP + .035, .1)], dress, 1);
    m.face([p(.27, HIP + .03, -.09), p(.28, LOW - .19, -.08), p(.28, LOW - .19, .08), p(.27, HIP + .03, .09)], legs, .82);
  }
  return asMesh(m);
}
