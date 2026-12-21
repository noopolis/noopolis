import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_DECK_THICK } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DetailIndex, TILE, tileGrid } from "./city-detail-index.ts";
import { drawDetailRails } from "./city-detail-rails.ts";
import { analyzePlatformHole, platformStairRoute } from "./city-platform-openings.ts";
import { drawRailViaducts } from "./city-rail-viaduct.ts";

const FRIEDRICHSTRASSE_PLATFORM_INDEX = 3849;
const FRIEDRICHSTRASSE_STOP: Point2 = [-309.1, -84.86];

interface Vertex3 {
  x: number;
  y: number;
  z: number;
}

function verticesOf(sink: BackdropSink): Vertex3[] {
  const out: Vertex3[] = [];
  const raw = sink.result();
  for (let i = 0; i + 5 < raw.length; i += 6) {
    out.push({ x: raw[i]!, y: raw[i + 1]!, z: raw[i + 2]! });
  }
  return out;
}

function ringCentroid(ring: readonly Point2[]): Point2 {
  let x = 0, z = 0;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / ring.length, z / ring.length];
}

describe("Berlin Friedrichstrasse elevated platform openings and details", () => {
  it("lines stairwell openings with grounded steps and guards while keeping egress and boarding lanes clear", () => {
    const map = cityMap("berlin");
    const elev = cityRailElevation(map);
    const cover = map.cover[FRIEDRICHSTRASSE_PLATFORM_INDEX];
    assert.ok(cover && cover.kind === "platform", "expected Friedrichstrasse platform #3849");
    const platY = elev.platformYAt(cover);
    assert.ok(platY !== undefined, "expected elevated Friedrichstrasse platform");
    assert.equal(cover.rings.length, 5, "expected outer ring + 4 mapped openings");

    const index = new DetailIndex(map);
    const viaductSink = new BackdropSink(1 << 14, map.city);
    drawRailViaducts(viaductSink, map, [], [FRIEDRICHSTRASSE_PLATFORM_INDEX], index);
    const viaductVerts = verticesOf(viaductSink);

    const soffitY = platY - PLATFORM_OVER_TRACK - VIADUCT_DECK_THICK;
    // Every mapped opening must have structural interior geometry (lining/steps/floor) strictly above soffit.
    for (let hi = 1; hi < cover.rings.length; hi++) {
      const hole: readonly Point2[] = cover.rings[hi]!;
      const inside: Vertex3[] = viaductVerts.filter((v) => pointInRing([v.x, v.z], hole));
      assert.ok(inside.length >= 24, `opening #${hi} must contain interior stair/shaft geometry, got ${inside.length}`);
      const belowPlat = inside.filter((v) => v.y < platY - 0.05 && v.y >= soffitY);
      assert.ok(belowPlat.length >= 12, `opening #${hi} must descend cleanly into lined well above soffit`);
      const belowSoffit = inside.filter((v) => v.y < soffitY - 0.01);
      assert.equal(belowSoffit.length, 0, `opening #${hi} must not poke below viaduct soffit`);
    }

    // Detail tile pass covering Platform #3849 and its nearby rails.
    const [l, r, n, f] = cover.box;
    const [left, , near] = map.bounds;
    const grid = tileGrid(map.bounds);
    const detailSink = new BackdropSink(1 << 16, map.city);
    const c0 = Math.max(0, Math.floor((l - left) / TILE));
    const c1 = Math.min(grid.columns - 1, Math.floor((r - left) / TILE));
    const r0 = Math.max(0, Math.floor((n - near) / TILE));
    const r1 = Math.min(grid.rows - 1, Math.floor((f - near) / TILE));
    for (let col = c0; col <= c1; col++) {
      for (let row = r0; row <= r1; row++) {
        drawDetailRails(detailSink, index, index.items(col, row));
      }
    }
    const detailVerts = verticesOf(detailSink);

    // Guardrails around foreground stairwell Hole 2 (rings[2]) must rise to ~1.05 m (0.44u) above platform.
    const hole2 = cover.rings[2]!;
    const [h2x, h2z] = ringCentroid(hole2);
    const hole2Guards = detailVerts.filter(
      (v) => Math.hypot(v.x - h2x, v.z - h2z) < 3.2 && v.y > platY + 0.15 && v.y < platY + 0.55,
    );
    assert.ok(hole2Guards.length >= 48, `expected side/end guardrails on Hole 2, got ${hole2Guards.length}`);

    // Open east entry of Hole 2 (near [-316.1, -85.6]) must remain clear of blocking guardrails.
    const entryBlocked = detailVerts.filter(
      (v) => Math.hypot(v.x - (-316.15), v.z - (-85.6)) < 0.35 && v.y > platY + 0.05 && v.y < platY + 0.85,
    );
    assert.equal(entryBlocked.length, 0, "open stair entry of Hole 2 must keep clear egress");

    // Boarding lane around S7 stop pose [-309.10, -84.86] must have zero elevated obstructions.
    const boardingBlocked = detailVerts.filter(
      (v) => Math.hypot(v.x - FRIEDRICHSTRASSE_STOP[0], v.z - FRIEDRICHSTRASSE_STOP[1]) < 0.7 && v.y > platY + 0.02,
    );
    assert.equal(boardingBlocked.length, 0, "boarding lane around S7 stop must stay completely clear");

    // Camera sightline corridor x=[-303..-312], z=[-82..-84], y=[4.1..6.4] must have zero platform guard/sign blocks.
    const corridorBlocked = detailVerts.filter(
      (v) => v.x >= -312 && v.x <= -303 && v.z >= -84 && v.z <= -82 && v.y >= 4.1 && v.y <= 5.2,
    );
    assert.equal(corridorBlocked.length, 0, "camera sightline corridor must stay clear of platform guards/signs");

    // Restrained DB station identification near closed west end of Hole 2 (above pedestrian headroom 2.1m).
    const stationSign = detailVerts.filter(
      (v) => Math.hypot(v.x - (-320.25), v.z - (-87.0)) < 1.2 && v.y > platY + 0.85 && v.y < platY + 1.25,
    );
    assert.ok(stationSign.length >= 30, `expected Friedrichstrasse station nameboard at Hole 2 closed end, got ${stationSign.length}`);

    // Catenary masts must not drop straight inside Hole 2's stairwell interior.
    const hole2InteriorTall = detailVerts.filter(
      (v) => pointInRing([v.x, v.z], hole2) && v.y > platY + 1.3 && v.y < platY + 2.4,
    );
    assert.equal(hole2InteriorTall.length, 0, "catenary mast must not pierce inside Hole 2 stairwell");
  });

  it("exports platformStairRoute with ten ascending tread centres and exit 0.20 units past the open lip", () => {
    const map = cityMap("berlin");
    const elev = cityRailElevation(map);
    const cover = map.cover[FRIEDRICHSTRASSE_PLATFORM_INDEX]!;
    const platY = elev.platformYAt(cover)!;
    const hole2 = analyzePlatformHole(cover.rings[2]!);
    assert.ok(hole2 && hole2.kind === "stair", "expected Hole 2 to classify as stair");

    const centerRoute = platformStairRoute(hole2, platY, 0);
    const laneRoute = platformStairRoute(hole2, platY, 0.34);
    assert.equal(centerRoute.length, 11, "expected 10 treads + 1 exit point");
    assert.equal(laneRoute.length, 11);

    // Strictly monotonically rising from bottom tread to platform exit.
    for (let i = 1; i < centerRoute.length; i++) {
      assert.ok(centerRoute[i]![1] > centerRoute[i - 1]![1], `step ${i} must rise above step ${i - 1}`);
    }
    const exit = centerRoute[centerRoute.length - 1]!;
    assert.equal(exit[1], platY, "exit point must land at platformY");
    // Exit sits 0.20 units beyond the open lip (halfL + 0.20 from hole center along entrySign * u).
    const exitAlong = (exit[0] - hole2.center[0]) * hole2.u[0] + (exit[2] - hole2.center[1]) * hole2.u[1];
    assert.ok(Math.abs(exitAlong * hole2.entrySign - (hole2.length / 2 + 0.2)) < 1e-4, "exit must lie 0.20u past lip");

    // Lateral lane offset shifts every waypoint by 0.34u along frame.n.
    const dx = laneRoute[0]![0] - centerRoute[0]![0];
    const dz = laneRoute[0]![2] - centerRoute[0]![2];
    assert.ok(Math.abs(Math.hypot(dx, dz) - 0.34) < 1e-4, "lateral lane offset must match 0.34u");

    // Lift shaft returns empty route.
    const hole3 = analyzePlatformHole(cover.rings[3]!);
    assert.ok(hole3 && hole3.kind === "lift");
    assert.deepEqual(platformStairRoute(hole3, platY, 0), []);
  });
});
