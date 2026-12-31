// Camera-zone definitions for authored Doral G20 summit venues in VenueGlbLayer:
// each zone mounts its desktop/phone GLB assets lazily only when the camera enters that zone,
// keeping memory minimal and sustaining 60 FPS across desktop and mobile at Detailed look.

import type { AxisView } from "./axis-camera.ts";

export interface PartPlacement {
  readonly id: string;
  readonly posM: readonly [number, number, number];
  readonly yaw?: number;
  readonly scale?: number;
}

export interface AssetSpec {
  readonly key: string;
  readonly desktop: string;
  readonly phone: string;
  readonly placements: readonly PartPlacement[];
  readonly lmGain?: number;
  readonly envScale?: number;
  readonly noShadow?: boolean;
}

export type VenueZoneId = "welcome" | "terrace" | "plenary" | "bilateral";

export interface VenueZoneSpec {
  readonly id: VenueZoneId;
  readonly origin: readonly [number, number, number];
  readonly radius: number;
  readonly maxEyeY: number;
  readonly env: "miami" | "plenary" | "bilateral";
  readonly assets: readonly AssetSpec[];
}

// Map buildings whose plain shells give way while the oval house and the lodges round its court stand:
// clubhouse, porch, lodges 1, 2, 3, 9 and 10 and the plenary hall.
export const COURT_BUILDINGS: ReadonlySet<number> = new Set([128, 183, 126, 127, 119, 118, 120, 3]);
// How far from the court its houses are drawn, in Builder units of 2.4 m.
export const COURT_SEEN = 33;
/** The outside of the plenary hall, which gives way while someone looks into the opened building. */
export const HALL_OUTSIDE = "hall-outside";

export const VENUE_ZONES: readonly VenueZoneSpec[] = [
  {
    id: "welcome",
    origin: [-182.0, 0.335, 16.0],
    radius: 14,
    maxEyeY: 6.0,
    env: "miami",
    assets: [
      { key: "welcome-front", desktop: "venue-welcome-front-near", phone: "venue-welcome-front-mid", placements: [{ id: "wf", posM: [0, 0, 0] }] },
      { key: "welcome-fountain", desktop: "horse-fountain-near", phone: "horse-fountain-middle", placements: [{ id: "wfn", posM: [0.0, -0.32, 0.50], scale: 1.06 }] },
      { key: "court-lodges", desktop: "venue-court-lodges-near", phone: "venue-court-lodges-mid", placements: [{ id: "wcl", posM: [0, 0, 0] }] },
      { key: "far-lodges", desktop: "venue-far-lodges-near", phone: "venue-far-lodges-mid", placements: [{ id: "wfl", posM: [0, 0, 0] }] },
      { key: "hall-outside", desktop: "venue-hall-outside-near", phone: "venue-hall-outside-mid", placements: [{ id: HALL_OUTSIDE, posM: [0, 0, 0] }] },
    ],
  },
  {
    id: "terrace",
    origin: [-260.0, 0.335, 220.0],
    radius: 16,
    maxEyeY: 8.0,
    env: "miami",
    assets: [
      { key: "terrace-venue", desktop: "venue-family-terrace-near", phone: "venue-family-terrace-mid", placements: [{ id: "ft", posM: [0, 0, 0] }] },
      {
        key: "terrace-palm-a", desktop: "date-palm-near", phone: "date-palm-far",
        placements: [{ id: "tp0", posM: [-10.45, 1.0, -8.8], yaw: 0.25, scale: 1.24 }],
      },
      {
        key: "terrace-palm-b", desktop: "date-palm-b-mid", phone: "date-palm-b-far",
        placements: [
          { id: "tp1", posM: [-24.2, 0.5, -10.5], yaw: 1.4, scale: 0.92 },
          { id: "tp2", posM: [7.25, -1.65, 1.85], yaw: 0.65, scale: 1.25 },
        ],
      },
    ],
  },
  {
    id: "plenary",
    origin: [-156.6333, 0.335, 102.0583],
    radius: 7.2,
    maxEyeY: 2.7,
    env: "plenary",
    assets: [
      { key: "plenary", desktop: "venue-plenary-hall-near", phone: "venue-plenary-hall-mid", placements: [{ id: "plenary", posM: [0, 0, 0] }] },
      { key: "plenary-seats", desktop: "venue-plenary-seats-near", phone: "venue-plenary-seats-mid", placements: [{ id: "plenary-seats", posM: [0, 0, 0] }] },
    ],
  },
  {
    id: "bilateral",
    origin: [-260.0, 0.335, 260.0],
    radius: 12,
    maxEyeY: 4.5,
    env: "bilateral",
    assets: [
      { key: "bilateral", desktop: "venue-bilateral-room-near", phone: "venue-bilateral-room-mid", placements: [{ id: "bilateral", posM: [0, 0, 0] }] },
    ],
  },
];

/** The middle of the plenary hall when this view stands in it at eye height, else undefined. */
export function hallSpot(view: AxisView): readonly [number, number, number] | undefined {
  const eye = view.perspective?.eye, { origin, maxEyeY } = VENUE_ZONES.find((z) => z.id === "plenary")!;
  if (!eye || (eye[1] ?? 0) >= maxEyeY) return;
  const x = ((eye[0] ?? 0) - origin[0]) * 2.4, z = ((eye[2] ?? 0) - origin[2]) * 2.4;
  return Math.abs(x) < 11.1 && Math.abs(z) < 6.9 ? origin : undefined;
}

/** Between the front glazing and the panelled north wall, outside the seated room. */
export function foyerSpot(view: AxisView): readonly [number, number, number] | undefined {
  const eye = view.perspective?.eye, { origin, maxEyeY } = VENUE_ZONES.find(z => z.id === "plenary")!;
  if (!eye || (eye[1] ?? 0) >= maxEyeY) return;
  const x = ((eye[0] ?? 0) - origin[0]) * 2.4, z = ((eye[2] ?? 0) - origin[2]) * 2.4;
  return Math.abs(x) < 14 && z > -26 && z <= -6.9 ? origin : undefined;
}
