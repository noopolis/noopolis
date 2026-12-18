// Regression guards for Pompeii wall clipping, Lupanar vault clearance and Forum crowd spread (defects 7b, 7c, 7d).
import assert from "node:assert/strict";
import { test } from "vitest";
import type { PopulationDay } from "@noopolis/model";
import { pompeiiPlaces, pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
import { forumMetres } from "../layout/pompeii-forum-frame.ts";
import { pompeiiHouseMesh } from "../layout/pompeii-house-kit.ts";
import { pompeiiHouse } from "../layout/pompeii-house-plan.ts";
import { resolvePeople, type PersonPosition } from "../layout/street-crowd-lives.ts";
import { outdoorAreas } from "./park-activity.ts";

const map = cityMap("pompeii");

test("Pompeii SidewalkObstacles detects ground-level buildings on elevated DEM terrain", () => {
  const obstacles = new SidewalkObstacles(map.ways, map);
  let detected = 0;
  for (const b of map.buildings) {
    if (b.outline || b.hidden || (b.rings[0]?.length ?? 0) < 3) continue;
    if (obstacles.inBuilding(b.centre[0], b.centre[1])) detected++;
  }
  assert.ok(detected > 400, `expected >400 Pompeii ground buildings detected, got ${detected}`);
});

test("Lupanar corridor barrel vault has zero intersecting timber lintels or open door leaves", () => {
  const building = map.buildings.find((b) => pompeiiHouse(b)?.special === "lupanar");
  assert.ok(building, "Lupanar building found");
  const lupanar = pompeiiHouse(building)!;
  const mesh = pompeiiHouseMesh(lupanar, true);
  // Vault spans x in [-2.36..2.71], z in [-0.40..1.34], springing at y = 2.35 up to 2.93.
  let hits = 0;
  for (const f of mesh.faces) {
    if (f.paint.finish !== "timber") continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, y, z] of f.points) {
      if (x! < minX) minX = x!;
      if (x! > maxX) maxX = x!;
      if (y! < minY) minY = y!;
      if (y! > maxY) maxY = y!;
      if (z! < minZ) minZ = z!;
      if (z! > maxZ) maxZ = z!;
    }
    if (maxX > -2.35 && minX < 2.70 && maxZ > -0.39 && minZ < 1.33 && maxY > 2.35 && minY < 2.95) {
      hits++;
    }
  }
  assert.equal(hits, 0, "no timber face may poke through the Lupanar barrel vault (y >= 2.35)");
});

test("Forum of Pompeii crowd spreads across the full travertine plaza by day and closes before 22:30", () => {
  const forumPlace = pompeiiPlaces.find((p) => p.id === "forum-pompeii")!;
  for (const aff of forumPlace.affordances) {
    const close = aff.hours?.[1];
    assert.ok(typeof close === "number" ? close <= 20 * 60 : false, `forum affordance ${aff.activity} closes by 20:00 (got ${String(close)})`);
  }
  const scene = cityMapScene(pompeiiSociety(), false);
  const forumArea = outdoorAreas(scene).find((a) => a.id === "forum-pompeii");
  assert.ok(forumArea?.ring, "forum-pompeii carries its full open travertine ring");
  assert.ok(forumArea.halfD >= 10, `Forum halfD spans the civic piazza length (got ${forumArea.halfD.toFixed(1)})`);

  // Resolve 60 midday occupants and confirm they scatter along >= 16 scene units (38+ m) of the plaza instead of clumping.
  const day: PopulationDay = {
    version: 1,
    places: ["forum-pompeii"],
    stays: { citizens: String.fromCharCode(1).repeat(60) },
    bindings: {},
    walks: [],
    clock: { minute: 780, seed: "42", uses: { "forum-pompeii": "park" }, roles: { citizens: "citizen" } },
  };
  const placed: PersonPosition[] = [];
  resolvePeople(day, 0.5, [-180, -100, 20, 120], [forumArea], (p) => placed.push(p), undefined, 15, [], { "forum-pompeii": 60 });
  assert.ok(placed.length >= 50, `placed ${placed.length} Forum visitors`);
  const zs = placed.map((p) => p.z);
  const zSpan = Math.max(...zs) - Math.min(...zs);
  assert.ok(zSpan >= 16, `Forum crowd spans >= 16 scene units north-south instead of clumping (got ${zSpan.toFixed(1)})`);
  const maxV = Math.max(...placed.map((p) => forumMetres(p.x, p.z)[1]));
  assert.ok(maxV <= 30, `Forum crowd stays north of the south forecourt, pedestals and arch (max v=${maxV.toFixed(1)} m)`);
});
