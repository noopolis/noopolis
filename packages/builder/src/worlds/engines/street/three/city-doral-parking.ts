// Crisp white US-standard parking stall markings across Trump National Doral's car parks. Real 3D GLB sedans & SUVs are instanced in these exact stalls
// by DoralAerialLayer (zero box cars!).
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { Surface, surfaceOf } from "../../../shared/three/index.ts";
import { Layer } from "./city-ground-layers.ts";
import { rgb, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";

const u = (m: number): number => m / CITY_UNIT;
const STALL_PAINT = rgb("#eeece4");

export interface DoralParkingRow {
  readonly x0: number;
  readonly z0: number;
  readonly count: number;
  readonly yaw: number;
  readonly doubleSided: boolean;
  readonly density: number;
  readonly seed: number;
}

// Verified car-park row positions in Doral scene units (1u = 2.4m) directly matching the photo.
export const DORAL_PARKING_ROWS: readonly DoralParkingRow[] = [
  // Main East Parking Lot (west of NW 87th Ave, north of small retention pond)
  { x0: -103.2, z0: -10.9, count: 24, yaw: 0, doubleSided: true, density: 0.84, seed: 11 },
  { x0: -94.0, z0: -10.9, count: 24, yaw: 0, doubleSided: true, density: 0.80, seed: 23 },
  { x0: -85.4, z0: -8.8, count: 20, yaw: 0, doubleSided: false, density: 0.72, seed: 37 },
  // East South Extension Lot (south of small retention pond)
  { x0: -103.2, z0: 44.9, count: 10, yaw: 0, doubleSided: true, density: 0.45, seed: 51 },
  { x0: -94.0, z0: 44.9, count: 10, yaw: 0, doubleSided: true, density: 0.38, seed: 67 },
  // South-East Overflow Parking Lot (centered cleanly inside the grey asphalt lot polygon!)
  { x0: -114.7, z0: 99.1, count: 14, yaw: -0.52, doubleSided: true, density: 0.72, seed: 79 },
  { x0: -105.7, z0: 105.4, count: 12, yaw: -0.52, doubleSided: true, density: 0.66, seed: 97 },
  // South Legends Ballroom Parking Strip (bottom center)
  { x0: -176.3, z0: 125.1, count: 26, yaw: Math.PI / 2, doubleSided: false, density: 0.78, seed: 113 },
  // West Ballroom / Spa Service Parking Strip
  { x0: -189.7, z0: 91.6, count: 16, yaw: 0, doubleSided: false, density: 0.72, seed: 131 },
];

/** Draws white US-standard parking stall stripes (2.75m x 5.2m) & worn asphalt wheel tracks owned by this tile. */
export function drawDoralCarParks(
  _sink: BackdropSink,
  ground: GroundSink,
  sq: readonly [number, number, number, number],
): void {
  const yPaint = GROUND_Y + 0.024;
  const stallW = u(2.75);
  const stallL = u(5.2);
  const lineW = u(0.14);

  for (const row of DORAL_PARKING_ROWS) {
    const c = Math.cos(row.yaw);
    const s = Math.sin(row.yaw);
    const q = (cx: number, cz: number, lx0: number, lx1: number, lz0: number, lz1: number): void => {
      const pt = (lx: number, lz: number): [number, number, number] => [cx + c * lx - s * lz, yPaint, cz + s * lx + c * lz];
      ground.quad(Layer.paint, pt(lx0, lz0), pt(lx1, lz0), pt(lx1, lz1), pt(lx0, lz1), STALL_PAINT, surfaceOf(Surface.paint, row.yaw));
    };

    const sides = row.doubleSided ? [-1, 1] : [1];
    for (let i = 0; i < row.count; i++) {
      const zOff = i * stallW;
      const sx = row.x0 - s * zOff;
      const sz = row.z0 + c * zOff;
      if (sx < sq[0] || sx >= sq[1] || sz < sq[2] || sz >= sq[3]) continue;

      if (row.doubleSided) q(sx, sz, -lineW * 0.5, lineW * 0.5, -stallW * 0.5, stallW * 0.5);
      for (const side of sides) {
        const xA = side > 0 ? 0 : -stallL;
        const xB = side > 0 ? stallL : 0;
        q(sx, sz, xA, xB, -stallW * 0.5, -stallW * 0.5 + lineW);
        if (i === row.count - 1) q(sx, sz, xA, xB, stallW * 0.5 - lineW, stallW * 0.5);
      }
    }
  }
  // Subtle darker worn asphalt wheel-track bands along the main parking aisles & NW 87th Ave travel lanes.
  // Clipped cleanly north of the small retention lake (z <= 25.0, lake starts at z=32.4) so nothing crosses water!
  const wearCol = rgb("#7e7d78");
  const wearBands: readonly (readonly [number, number, number, number])[] = [
    [-108.5, -106.5, -12, 25], [-99.8, -97.8, -12, 26], [-91.0, -89.0, -12, 28],
    [-82.4, -81.0, -40, 128], [-78.8, -77.4, -40, 128],
  ];
  for (const [wx0, wx1, wz0, wz1] of wearBands) {
    const a = Math.max(wx0, sq[0]), b = Math.min(wx1, sq[1]);
    const c = Math.max(wz0, sq[2]), d = Math.min(wz1, sq[3]);
    if (b - a < 0.2 || d - c < 0.2) continue;
    ground.quad(Layer.paint, [a, yPaint - 0.004, c], [b, yPaint - 0.004, c], [b, yPaint - 0.004, d], [a, yPaint - 0.004, d], wearCol, surfaceOf(Surface.asphalt, 0));
  }
}
