import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { compileProject, validateSociety } from "@noopolis/model";
import { amsterdamSociety, berlinSociety } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { cityMap } from "./city-map-data.ts";
import { RAIL_Y, TRACK_Y } from "./city-map-levels.ts";
import { pointInRing } from "./city-map-plane.ts";
import { grandStation } from "./city-map-station.ts";

interface ServiceDef {
  mode: string;
  stops: { id: string; path: number[][] }[];
}

test("Berlin Stadtbahn S3/S5/S7 run on top of viaduct buildings with zero clipping", () => {
  const files = compileProject(validateSociety(berlinSociety()), liveSessionFiles);
  const world = parse(String(files["preview/Simfile"])) as { services?: Record<string, ServiceDef> };
  const map = cityMap("berlin");
  const solidViaduct = map.buildings.filter((b) => !b.hidden && !b.outline && !grandStation(b) && (b.base ?? 0) <= 1.5);

  for (const serviceId of ["line-s3", "line-s5", "line-s7"]) {
    const svc = world.services?.[serviceId];
    assert.ok(svc, `missing ${serviceId}`);
    let maxY = 0;
    let clips = 0;
    for (const stop of svc.stops) {
      for (let i = 0; i + 1 < stop.path.length; i++) {
        const a = stop.path[i]!;
        const b = stop.path[i + 1]!;
        const dist = Math.hypot((b[1] ?? 0) - (a[1] ?? 0), (b[3] ?? 0) - (a[3] ?? 0));
        const steps = Math.max(1, Math.ceil(dist / 2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const x = (a[1] ?? 0) * (1 - t) + (b[1] ?? 0) * t;
          const y = (a[2] ?? 0) * (1 - t) + (b[2] ?? 0) * t;
          const z = (a[3] ?? 0) * (1 - t) + (b[3] ?? 0) * t;
          if (y > maxY) maxY = y;
          for (const bld of solidViaduct) {
            const [l, r, n, f] = bld.box;
            if (x < l || x > r || z < n || z > f) continue;
            if (bld.top > TRACK_Y && pointInRing([x, z], bld.rings[0] ?? []) && y < bld.top) {
              clips++;
            }
          }
        }
      }
    }
    assert.ok(maxY >= 5, `${serviceId} rises onto 5.0 viaduct arches (maxY=${maxY.toFixed(2)})`);
    assert.equal(clips, 0, `${serviceId} has ${clips} samples clipping through viaduct buildings`);
  }
});

test("Amsterdam ground-level trams remain at RAIL_Y", () => {
  const files = compileProject(validateSociety(amsterdamSociety()), liveSessionFiles);
  const world = parse(String(files["preview/Simfile"])) as { services?: Record<string, ServiceDef> };
  const tram = world.services?.["line-tram-2"];
  assert.ok(tram);
  for (const stop of tram.stops) {
    for (const wp of stop.path) {
      assert.equal(wp[2], RAIL_Y, `Amsterdam tram 2 stays at RAIL_Y (${RAIL_Y})`);
    }
  }
});
