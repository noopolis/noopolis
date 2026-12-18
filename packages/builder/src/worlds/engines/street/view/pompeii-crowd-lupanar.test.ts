// Regression guards for Pompeii wall clipping, Lupanar vault clearance, toga clearance and Forum crowd spread
// (defects 7b, 7c, 7d).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "vitest";
import type { PopulationDay } from "@noopolis/model";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { readGlb } from "../../../shared/three/body-glb.ts";
import { drawGarment } from "../../../shared/three/robot-garments.ts";
import { machineBody } from "../../../shared/three/robot-model.ts";
import { pompeiiPlaces } from "../../../../simulation/cities/pompeii-places.ts";
import { pompeiiSociety } from "../../../../simulation/cities/pompeii-society.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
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

test("toga sash clears the GLB robot torso on both chest and back across all chassis trims", () => {
  const glbPath = path.resolve(import.meta.dirname, "../../../shared/three/bodies/robot.glb");
  const parsed = readGlb(new Uint8Array(readFileSync(glbPath)));
  for (const [kind, trim] of [["scout", 0.84], ["standard", 1], ["armoured", 1.13]] as const) {
    const body = cityMesh();
    machineBody(body, parsed, kind, "standing");
    let bodyMinX = Infinity, bodyMaxX = -Infinity;
    for (const f of body.faces) {
      for (const [x, y, z] of f.points) {
        if (y! >= 0.44 && y! <= 0.76 && Math.abs(z!) <= 0.22 * trim) {
          if (x! < bodyMinX) bodyMinX = x!;
          if (x! > bodyMaxX) bodyMaxX = x!;
        }
      }
    }
    const cloth = cityMesh();
    drawGarment(cloth, "toga", "standing", trim);
    let sashFront = -Infinity, sashBack = Infinity;
    for (const f of cloth.faces) {
      for (const [x, y, z] of f.points) {
        if (y! >= 0.44 && y! <= 0.76 && Math.abs(z!) <= 0.16 * trim) {
          if (x! > sashFront) sashFront = x!;
          if (x! < sashBack) sashBack = x!;
        }
      }
    }
    assert.ok(sashFront >= bodyMaxX + 0.015, `${kind} front toga (${sashFront.toFixed(3)}) clears chassis (${bodyMaxX.toFixed(3)})`);
    assert.ok(sashBack <= bodyMinX - 0.015, `${kind} back toga (${sashBack.toFixed(3)}) clears chassis (${bodyMinX.toFixed(3)})`);
  }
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
  assert.ok(forumArea.halfD >= 14, `Forum halfD spans the full plaza length (got ${forumArea.halfD.toFixed(1)})`);

  // Resolve 60 midday occupants and confirm they scatter along >= 22 scene units (52 m) of the plaza instead of clumping.
  const day: PopulationDay = {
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
  assert.ok(zSpan >= 22, `Forum crowd spans >= 22 scene units north-south instead of clumping (got ${zSpan.toFixed(1)})`);
});
