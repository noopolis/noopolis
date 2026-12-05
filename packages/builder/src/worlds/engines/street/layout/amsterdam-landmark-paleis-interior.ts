// Inside the Paleis op de Dam, whose plan's hall runs east to west between the two courtyards
// (amsterdam-map-landmarks.ts): on the ground floor the galleries behind the Vierschaar; on the main floor the
// Burgerzaal, its white marble floor inlaid with the two hemispheres of the earth and between them the northern
// sky, marble pilasters along its walls and Atlas carrying the heavens at its west end. Fixtures in the plan frame
// about its origin, heights above each floor.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { lathe } from "./amsterdam-landmark-kit.ts";
import type { Point3 } from "./street-path-types.ts";
import type { LandmarkLook } from "./skin-amsterdam-landmarks.ts";

const FLOOR = .136, TAU = Math.PI * 2;

/** The palace's floors of fixtures: the ground floor's galleries, the Burgerzaal, the upper galleries. */
export function paleisFixtures(frame: PlaceFrame, look: LandmarkLook): FloorFixtures[] {
  const { layout } = frame, [z0, z1] = layout.hall, mid = (z0 + z1) / 2, [x0, x1] = layout.hallRun;
  const height = (frame.levels[2] ?? 6) - (frame.levels[1] ?? 3), m = citySolids();
  const inside = (x: number, z: number): boolean => inFootprint([x, z], frame.rings);
  // The west end: where the plan's x runs toward the world's west.
  const west = Math.cos(frame.yaw) >= 0 ? x0 : x1, east = west === x0 ? 1 : -1;
  // The marble floor, in great squares, then the three maps along the hall's middle.
  for (let x = x0; x < x1 - .1; x += 1.2) for (let z = z0 + .05, k = 0; z < z1 - .1; z += 1.2, k++) {
    const xb = Math.min(x1, x + 1.18), zb = Math.min(z1 - .05, z + 1.18);
    if (inside((x + xb) / 2, (z + zb) / 2)) m.face([[x, FLOOR, z], [xb, FLOOR, z], [xb, FLOOR, zb], [x, FLOOR, zb]], look.slabs[(k + Math.round(Math.abs(x))) % 2]!);
  }
  const length = x1 - x0, r = Math.min((z1 - z0) * .4, length / 7), centre = (x0 + x1) / 2;
  hemisphere(m, centre - east * r * 2.3, mid, r, look, 0);
  sky(m, centre, mid, r * .9, look);
  hemisphere(m, centre + east * r * 2.3, mid, r, look, 1);
  // Pilasters along both long walls, and Atlas with the heavens at the west end.
  for (let x = x0 + .8; x < x1 - .5; x += 1.6) for (const z of [z0 + .12, z1 - .12])
    if (inside(x, z)) m.box(x, FLOOR, z, .34, Math.min(height - .2, 2.9), .2, look.marble);
  const ax = west + east * 1.3;
  m.box(ax, FLOOR, mid, 1.1, .7, 1.1, look.marble);
  lathe(m, ax, mid, [[.3, .84], [.34, 1.4], [.22, 1.9], [.1, 2.05]], 6, look.marble);
  lathe(m, ax, mid, [[0, 1.85], [.5, 2.15], [.62, 2.55], [.5, 2.95], [0, 3.25]], 10, "#3d5f8a");
  return [
    { faces: [], labels: [{ name: "Galleries", at: [centre, .6, mid] }] },
    { faces: m.faces, labels: [{ name: "Burgerzaal", at: [centre, .5, mid + r * 1.2] }, { name: "Atlas", at: [ax, 3.4, mid] }] },
    { faces: [], labels: [{ name: "Upper galleries", at: [centre, .6, mid] }] },
  ];
}

// A ring of inlay between radii r0 and r1 at height y.
function ring(m: CitySolids, x: number, z: number, r0: number, r1: number, y: number, color: string, sides = 32): void {
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, b = (i + 1) * TAU / sides, p = (r: number, t: number): Point3 => [x + r * Math.cos(t), y, z + r * Math.sin(t)];
    m.face([p(r0, a), p(r1, a), p(r1, b), p(r0, b)], color);
  }
}

// One hemisphere of the earth: its rim, meridians and the continents as dark inlay, drawn from a fixed set of shapes.
function hemisphere(m: CitySolids, x: number, z: number, r: number, look: LandmarkLook, side: number): void {
  m.oval(x, FLOOR + .004, z, r, r, look.marble, 32);
  ring(m, x, z, r * .94, r, FLOOR + .008, look.inlay);
  for (const t of [0, Math.PI / 2]) m.box(x, FLOOR + .006, z, Math.abs(Math.cos(t)) * r * 1.9 + .03, .002, Math.abs(Math.sin(t)) * r * 1.9 + .03, look.inlay);
  const lands: readonly (readonly [number, number, number])[] = side
    ? [[-.25, -.35, .32], [.1, -.4, .28], [.0, .15, .3], [.45, .1, .2], [.4, .55, .16]]
    : [[-.2, -.4, .3], [-.35, -.05, .18], [.05, .35, .3], [.15, .1, .14]];
  for (const [dx, dz, size] of lands) {
    const points: Point3[] = Array.from({ length: 9 }, (_, i) => {
      const a = i * TAU / 9, wobble = 1 + .25 * Math.sin(i * 2.3 + dx * 7);
      return [x + (dx + Math.cos(a) * size * wobble) * r, FLOOR + .01, z + (dz + Math.sin(a) * size * wobble * .8) * r];
    });
    m.face(points, look.inlay);
  }
}

// The northern sky between them: its rim and ecliptic, and stars set in brass.
function sky(m: CitySolids, x: number, z: number, r: number, look: LandmarkLook): void {
  m.oval(x, FLOOR + .004, z, r, r, look.marble, 32);
  ring(m, x, z, r * .92, r, FLOOR + .008, look.inlay);
  ring(m, x + r * .12, z, r * .55, r * .6, FLOOR + .008, look.gold, 24);
  for (let i = 0; i < 28; i++) {
    const a = i * 2.4, d = r * (.15 + .7 * ((i * 37) % 100) / 100);
    m.oval(x + Math.cos(a) * d, FLOOR + .012, z + Math.sin(a) * d, .05, .05, look.gold, 5);
  }
}
