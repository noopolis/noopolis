// Unit tests for the generic DEM terrain heightfield: smooth bicubic interpolation, data-declared
// flat-topped rock plateaus and steep cliffs, smooth surface normals and zero-cost FLAT_TERRAIN.
import assert from "node:assert/strict";
import { test } from "vitest";
import { encodeTerrain } from "./city-map-format.ts";
import {
  createTerrainField, FLAT_TERRAIN, footprintTerrainRange, seatOffsetForFootprint, signedDistanceToRing,
  type TerrainPlateauSpec,
} from "./city-map-terrain.ts";
import { cityMap } from "./city-map-data.ts";
import type { Point2 } from "./street-path-types.ts";

test("FLAT_TERRAIN returns zero height and upward unit normal with no allocations", () => {
  assert.equal(FLAT_TERRAIN.hasTerrain, false);
  assert.equal(FLAT_TERRAIN.offsetAt(12, -8), 0);
  assert.deepEqual(FLAT_TERRAIN.normalAt(12, -8), [0, 1, 0]);
  assert.deepEqual(FLAT_TERRAIN.ringRange([[0, 0], [10, 0], [10, 10]]), { min: 0, max: 0, mean: 0 });
});

test("bicubic DEM terrain produces smooth height gradients and valid unit normals", () => {
  const cols = 6, rows = 6;
  const dm: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Gentle symmetric hill peaking near center.
      const dx = c - 2.5, dz = r - 2.5;
      dm.push(Math.round(Math.max(0, 400 - (dx * dx + dz * dz) * 35)));
    }
  }
  const field = createTerrainField([-50, 50, -50, 50], encodeTerrain(cols, rows, dm));
  assert.equal(field.hasTerrain, true);
  assert.ok(field.offsetAt(0, 0) > field.offsetAt(40, 40));

  // Normals are unit-length, point upward, and tilt away from the summit.
  const nEast = field.normalAt(20, 0);
  assert.ok(Math.abs(Math.hypot(nEast[0], nEast[1], nEast[2]) - 1) < 1e-6);
  assert.ok(nEast[1] > 0.5 && nEast[0] > 0, "east flank normal tilts +x");
  const nCenter = field.normalAt(0, 0);
  assert.ok(nCenter[1] > 0.99, "summit normal points straight up");
});

test("declared plateau shapes a flat-topped rock with near-vertical cliffs at its rim", () => {
  const cols = 8, rows = 8;
  // Sloped 30 m DEM bump smoothed across the center (like a real DEM over an outcrop).
  const dm: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dist = Math.hypot(c - 3.5, r - 3.5);
      dm.push(Math.round(Math.max(0, 900 - dist * 220)));
    }
  }
  const ring: Point2[] = [[-16, -12], [16, -12], [16, 12], [-16, 12]];
  const plateau: TerrainPlateauSpec = {
    ring,
    box: [-16, 16, -12, 12],
    elevation: 45, // 108 m / 2.4
    cliffWidth: 4,
  };
  assert.ok(signedDistanceToRing(0, 0, ring) < -10);
  assert.ok(signedDistanceToRing(20, 0, ring) > 3.5);

  const field = createTerrainField([-60, 60, -60, 60], encodeTerrain(cols, rows, dm), [plateau]);
  // Inside the plateau, corner-to-center height variation stays tiny (< 1.5 scene units, i.e. 1-2 stone courses).
  const span = field.ringRange([[-12, -8], [12, -8], [12, 8], [-12, 8]]);
  assert.ok(span.max - span.min < 1.5, `flat top variation ${span.max - span.min}`);
  assert.ok(Math.abs(span.mean - 45) < 2, `plateau near target elevation (${span.mean})`);

  // Just outside the rim, elevation drops sharply across cliffWidth with steep cliff normals.
  const rimH = field.offsetAt(16, 0);
  const footH = field.offsetAt(21, 0);
  assert.ok(rimH - footH > 12, `steep cliff drop (${rimH - footH})`);
  const cliffN = field.normalAt(18, 0);
  assert.ok(cliffN[0] > 0.5, `cliff face normal tilts strongly outward (nx=${cliffN[0]})`);
});

test("linear plateau profile produces a constant-grade ramp without smoothstep mid-slope steepening", () => {
  const cols = 4, rows = 4;
  const dm = new Array<number>(cols * rows).fill(240); // flat 24 m surrounding ground
  const ring: Point2[] = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  const linearField = createTerrainField([-60, 60, -60, 60], encodeTerrain(cols, rows, dm), [
    { ring, box: [-10, 10, -10, 10], elevation: 7.5, cliffWidth: 10, profile: "linear" },
  ]);
  const smoothField = createTerrainField([-60, 60, -60, 60], encodeTerrain(cols, rows, dm), [
    { ring, box: [-10, 10, -10, 10], elevation: 7.5, cliffWidth: 10, profile: "smooth" },
  ]);
  // At quarter, half, and three-quarter distance along cliffWidth=10 (x=12.5, 15, 17.5), linear drops uniformly.
  const h0 = linearField.offsetAt(10, 0), h25 = linearField.offsetAt(12.5, 0), h50 = linearField.offsetAt(15, 0), h75 = linearField.offsetAt(17.5, 0), h100 = linearField.offsetAt(20, 0);
  assert.ok(Math.abs((h25 - h0) - (h50 - h25)) < 1e-6, "uniform first-half gradient");
  assert.ok(Math.abs((h75 - h50) - (h100 - h75)) < 1e-6, "uniform second-half gradient");
  // Mid-slope gradient of smoothstep is 1.5x steeper than linear.
  const linSlope = linearField.offsetAt(15.5, 0) - linearField.offsetAt(14.5, 0);
  const smoSlope = smoothField.offsetAt(15.5, 0) - smoothField.offsetAt(14.5, 0);
  assert.ok(smoSlope > linSlope * 1.4, `smoothstep midpoint slope (${smoSlope.toFixed(3)}) exceeds linear (${linSlope.toFixed(3)})`);
});

test("footprintTerrainRange and seatOffsetForFootprint seat buildings above interior crests and slopes", () => {
  const cols = 6, rows = 6;
  const dm: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Hill crest peaking at the centre of the grid so corners sit lower than the interior.
      const dx = c - 2.5, dz = r - 2.5;
      dm.push(Math.round(Math.max(0, 600 - (dx * dx + dz * dz) * 60)));
    }
  }
  const field = createTerrainField([-40, 40, -40, 40], encodeTerrain(cols, rows, dm));
  const footprint: Point2[][] = [[[-20, -20], [20, -20], [20, 20], [-20, 20]]];
  const range = footprintTerrainRange(footprint, field.offsetAt);
  const cornerMax = Math.max(...footprint[0]!.map(([x, z]) => field.offsetAt(x, z)));
  assert.ok(range.max > cornerMax + 5, `interior crest (${range.max}) exceeds corners (${cornerMax})`);
  const seat = seatOffsetForFootprint(footprint, field.offsetAt);
  assert.ok(seat >= field.offsetAt(0, 0), `seat (${seat}) sits above central crest`);
});

test("no drawn building base sits below its DEM terrain on terrain cities", () => {
  for (const id of ["rome", "athens", "pompeii"] as const) {
    const map = cityMap(id);
    assert.equal(map.hasTerrain, true, `${id} has terrain`);
    let worstBelow = 0;
    let worstName = "";
    for (const b of map.buildings) {
      if (b.hidden || b.outline || b.use === "houseboat" || !b.rings[0]?.length) continue;
      const { max } = footprintTerrainRange(b.rings, map.groundOffset);
      const below = max - b.base;
      if (below > worstBelow) {
        worstBelow = below;
        worstName = b.name ?? `#${b.index}`;
      }
    }
    assert.equal(worstBelow, 0, `${id} has building ${worstName} below terrain by ${worstBelow.toFixed(3)} units`);
  }
});
