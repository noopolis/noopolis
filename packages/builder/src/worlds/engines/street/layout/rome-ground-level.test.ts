// Regression guards for unified terrain ground heights, hidden open-ground pick meshes,
// grounded people (walkers, standers, square occupants, shop life, Colosseum arrivals),
// and the flat travertine Area Colossei square with Temple of Venus and Roma east wall and corner stairs.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { pinLook } from "../../../core/index.ts";
import { citySolids, inFootprint } from "../../../shared/layout/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { groundSurfaceY } from "./city-ground-level.ts";
import { colosseumArrivals, colosseumSeating } from "./colosseum-crowd.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import { drawTempleVenusRoma } from "./rome-landmark-temples.ts";
import { placeVisibleCrowd } from "./street-crowd-placement.ts";
import { applyGroupFormations } from "./street-group-formation.ts";
import { carriagewayBlock, squareOccupants } from "./street-square-life.ts";
import { cityBackdrop } from "../three/city-backdrop.ts";
import { Layer } from "../three/city-ground-layers.ts";
import { shopLife } from "../view/ancient-shop-life.ts";
import { crowdRoom } from "../view/crowd-ground.ts";
import { outdoorAreas, withoutShowSeats } from "../view/park-activity.ts";
import { groundStreetPoses } from "../view/street-ground-poses.ts";
import { streetCrowdIndex } from "../view/street-walkers.ts";

/** Depth-tested top ground height at (x, z) from the drawn ground tile covering that point. */
function tileTopGroundY(mapId: string, points: readonly (readonly [number, number])[]): Map<string, number> {
  const map = cityMap(mapId);
  const backdrop = cityBackdrop(map, new Set(), { streamed: true });
  const tiles = backdrop.tiles;
  while (tiles.prepare && !tiles.prepare());
  const level = tiles.levels[0]!;
  const built = new Map<string, { v: Float32Array; layers: readonly number[]; stride: number }>();
  const out = new Map<string, number>();

  for (const [x, z] of points) {
    const col0 = Math.floor((x - tiles.left) / level.size);
    const row0 = Math.floor((z - tiles.near) / level.size);
    let bestY = -Infinity;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const col = col0 + dc, row = row0 + dr;
        const key = `${col}_${row}`;
        let data = built.get(key);
        if (!data) {
          const tile = level.box(col, row) ? level.build(col, row) : undefined;
          if (tile?.ground && tile.layers?.length) {
            const entry = { v: tile.ground, layers: tile.layers, stride: tile.ground.length / tile.layers.at(-1)! };
            data = entry;
            built.set(key, entry);
          }
        }
        if (!data) continue;
        const { v, layers, stride } = data;
        for (let layer = 0; layer < Math.min(Layer.paint, layers.length - 1); layer++) {
          if (layer === Layer.water) continue;
          for (let i = layers[layer]!; i < layers[layer + 1]!; i += 3) {
            const a = i * stride, b = (i + 1) * stride, c = (i + 2) * stride;
            const ax = v[a]!, ay = v[a + 1]!, az = v[a + 2]!;
            const bx = v[b]!, by = v[b + 1]!, bz = v[b + 2]!;
            const cx = v[c]!, cy = v[c + 1]!, cz = v[c + 2]!;
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(d) < 1e-12) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
            const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
            if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
            const y = u * ay + w * by + (1 - u - w) * cy;
            if (y > bestY) bestY = y;
          }
        }
      }
    }
    if (Number.isFinite(bestY)) out.set(`${x},${z}`, bestY);
  }
  return out;
}

test("groundSurfaceY matches drawn terrain ground tiles within 5 cm across Rome, Pompeii and Athens", () => {
  const romePts: readonly (readonly [number, number])[] = [
    [182, 95],   // Area Colossei travertine west
    [190, 82],   // Area Colossei NE near Colossus
    [185.9, 92], // way#11 basalt carriageway
    [183.6, 92], // way#11 raised sidewalk
    [176, 111],  // Via Sacra near Meta Sudans
    [16, 4],     // Forum Romanum travertine
    [14, -102],  // Forum of Trajan marble
    [150.1, 101.4], // Via Sacra sloped hill
  ];
  const romeDrawn = tileTopGroundY("rome", romePts);
  const rome = cityMap("rome");
  for (const [x, z] of romePts) {
    const drawn = romeDrawn.get(`${x},${z}`);
    assert.ok(drawn !== undefined, `missing drawn tile at (${x},${z})`);
    const cm = Math.abs(groundSurfaceY(rome, x, z) - drawn) * CITY_UNIT * 100;
    assert.ok(cm < 5, `Rome (${x},${z}) off by ${cm.toFixed(1)} cm`);
  }

  // Athens sloped Agora cover must also hug groundSurfaceY within 5 cm (no coarse depth-4 chord bow).
  const athens = cityMap("athens");
  const agora = athens.cover.find((c) => c.name === "Athenian Agora")!;
  assert.ok(agora, "Athenian Agora cover exists");
  const athensPts: [number, number][] = [];
  for (let gx = 0; gx <= 4; gx++) {
    for (let gz = 0; gz <= 4; gz++) {
      const x = agora.box[0] + ((agora.box[1] - agora.box[0]) * (gx + 0.5)) / 5;
      const z = agora.box[2] + ((agora.box[3] - agora.box[2]) * (gz + 0.5)) / 5;
      if (inFootprint([x, z], agora.rings)) athensPts.push([x, z]);
    }
  }
  const athensDrawn = tileTopGroundY("athens", athensPts);
  for (const [x, z] of athensPts) {
    const drawn = athensDrawn.get(`${x},${z}`);
    assert.ok(drawn !== undefined, `missing Athens drawn tile at (${x},${z})`);
    const cm = Math.abs(groundSurfaceY(athens, x, z) - drawn) * CITY_UNIT * 100;
    assert.ok(cm < 5, `Athens Agora (${x.toFixed(1)},${z.toFixed(1)}) off by ${cm.toFixed(1)} cm`);
  }
});

test("open-ground pick meshes are hidden from rendering on terrain maps while staying pickable", () => {
  const scene = cityMapScene(validateSociety(romeSociety()), false, false, undefined, true);
  const plaza = scene.buildings.get("colosseum-plaza")!;
  assert.ok(plaza, "colosseum-plaza exists");
  assert.ok(scene.mesh.owners.has("colosseum-plaza"), "colosseum-plaza stays pickable in mesh.owners");
  const span = (scene.mesh.culledSpans ?? []).find((s) => s.first === plaza.shell.first && s.end === plaza.shell.end);
  assert.ok(span?.hidden === true, "colosseum-plaza drawOpenGround span must be hidden so no blank slope pokes through paving");
});

test("Rome walkers, square occupants, shop life, groundStreetPoses and Colosseum arrivals stand within 5 cm of groundSurfaceY", () => {
  pinLook("detailed");
  try {
    const project = validateSociety(romeSociety());
    const map = cityMap("rome");
    const scene = cityMapScene(project, false, false, undefined, false);
    const outdoor = withoutShowSeats(outdoorAreas(scene));
    const idx = streetCrowdIndex(scene, project);
    const room = crowdRoom(scene)(idx)!;
    room.begin(1e9);
    const colBox: readonly [number, number, number, number] = [120, 260, 50, 150];

    let walkCount = 0;
    placeVisibleCrowd({
      index: idx,
      bounds: colBox,
      room,
      minute: 660,
      crowd: { at: {}, travelling: 3000 },
      recordedMoving: 0,
      seed: "rome-ground-test",
      renderTick: 100,
      residentScale: scene.residentScale ?? 1,
      maxTotal: 2000,
      emit: (at) => {
        walkCount++;
        const cm = Math.abs(at[1]! - groundSurfaceY(map, at[0]!, at[2]!)) * CITY_UNIT * 100;
        assert.ok(cm < 5, `walker at (${at[0]!.toFixed(1)},${at[2]!.toFixed(1)}) off by ${cm.toFixed(1)} cm`);
      },
    });
    assert.ok(walkCount > 50, `expected >50 walkers near Colosseum/Via Sacra, got ${walkCount}`);

    const roads = scene.carriageways?.length ? scene.carriageways : scene.streetPaths?.roads ?? [];
    const offRoad = carriagewayBlock(roads);
    let sqCount = 0;
    squareOccupants(outdoor.filter((a) => a.id === "colosseum-plaza" || a.id === "rome-forum" || a.id === "forum-trajan"),
      [], { "colosseum-plaza": 120, "rome-forum": 80, "forum-trajan": 80 }, "rome-ground-test", 100,
      scene.residentScale ?? 1, [-1000, 1000, -1000, 1000], (sq) => {
        if (sq.activity === "sitting") return;
        sqCount++;
        const cm = Math.abs(sq.y - groundSurfaceY(map, sq.x, sq.z)) * CITY_UNIT * 100;
        assert.ok(cm < 5, `square occupant ${sq.id} off by ${cm.toFixed(1)} cm`);
      }, undefined, offRoad);
    assert.ok(sqCount > 100, `expected >100 square occupants, got ${sqCount}`);

    const shops = shopLife(map, 660, {
      w: 2000, h: 2000, scale: 1, fit: 1, center: [0, 0, 0], ox: 1000, oy: 1000,
      right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0],
      project: ([x = 0, , z = 0]) => ({ x: 1000 + x, y: 1000 + z, depth: 0 }),
    });
    assert.ok(shops.length > 20, "shopLife emits Roman shop standers");
    for (const sp of shops) {
      const cm = Math.abs(sp.at[1]! - groundSurfaceY(map, sp.at[0]!, sp.at[2]!)) * CITY_UNIT * 100;
      assert.ok(cm < 5, `shop stander ${sp.id} off by ${cm.toFixed(1)} cm`);
    }

    // groundStreetPoses grounds sunk and floating outdoor poses while preserving raised porches (>84 cm) and indoor/placed poses.
    const sunk = { id: "sunk", mode: "walk", moving: true, at: [183.6, 5.0, 92.0] };
    const highWalk = { id: "high", mode: "walk", moving: true, at: [182.0, 9.0, 95.0] };
    const porch = { id: "porch", mode: "walk", moving: false, at: [182.0, groundSurfaceY(map, 182, 95) + 0.6, 95.0] };
    groundStreetPoses([sunk, highWalk, porch], map);
    assert.ok(Math.abs(sunk.at[1]! - groundSurfaceY(map, sunk.at[0]!, sunk.at[2]!)) * CITY_UNIT * 100 < 1);
    assert.ok(Math.abs(highWalk.at[1]! - groundSurfaceY(map, highWalk.at[0]!, highWalk.at[2]!)) * CITY_UNIT * 100 < 1);
    assert.ok(porch.at[1]! > groundSurfaceY(map, 182, 95) + 0.55, "raised porch stander stays on porch");

    // applyGroupFormations re-grounds members shifted sideways across sloped streets or kerbs (e.g. families with children).
    const formed = applyGroupFormations([
      { id: "fam.0", group: "fam", moving: true, at: [150.1, groundSurfaceY(map, 150.1, 101.4), 101.4], heading: 0.4 },
      { id: "fam.1", group: "fam", moving: true, at: [150.1, groundSurfaceY(map, 150.1, 101.4), 101.4], heading: 0.4 },
      { id: "fam.2", group: "fam", moving: true, at: [150.1, groundSurfaceY(map, 150.1, 101.4), 101.4], heading: 0.4 },
    ], 1, undefined, (x, z) => groundSurfaceY(map, x, z));
    for (const member of formed) {
      const cm = Math.abs(member.at![1]! - groundSurfaceY(map, member.at![0]!, member.at![2]!)) * CITY_UNIT * 100;
      assert.ok(cm < 1, `formed group member ${member.id} off by ${cm.toFixed(1)} cm`);
    }

    const col = map.buildings.find((b) => b.name === "Amphitheatrum Flavium")!;
    const seats = colosseumSeating(map, col);
    const there = new Uint8Array(seats.length);
    let arrCount = 0;
    colosseumArrivals(map, col, 465, there, (sp) => {
      if (sp.walled || !sp.at) return;
      const dist = Math.hypot(sp.at[0] - col.centre[0], sp.at[2] - col.centre[1]);
      if (dist < 42) return; // on the Colosseum's own steps/apron
      arrCount++;
      const cm = Math.abs(sp.at[1] - groundSurfaceY(map, sp.at[0], sp.at[2])) * CITY_UNIT * 100;
      assert.ok(cm < 5, `Colosseum arrival at (${sp.at[0].toFixed(1)},${sp.at[2].toFixed(1)}) off by ${cm.toFixed(1)} cm`);
    });
    assert.ok(arrCount > 10, `expected Colosseum arrivals at 07:45, got ${arrCount}`);
  } finally {
    pinLook(null);
  }
});

test("Area Colossei is flat paved travertine between Temple of Venus and Roma east wall, Colossus, Meta Sudans, Arch and Colosseum", () => {
  const map = cityMap("rome");
  const plaza = map.cover.find((c) => c.name === "Area Colossei")!;
  const tvr = map.buildings.find((b) => b.name === "Temple of Venus and Roma")!;
  assert.ok(plaza && tvr, "Area Colossei and Temple of Venus and Roma exist");
  const f = landmarkFrame(tvr.rings[0]!);

  // Every sample in the open square east of the temple wall is flat at 14.0 m and inside the travertine cover.
  for (const [x, z] of [[186, 75], [190, 82], [182, 95], [176, 106], [196, 75], [186, 111], [186, 127], [198, 92]] as const) {
    assert.ok(inFootprint([x, z], plaza.rings), `(${x},${z}) must lie inside Area Colossei travertine cover`);
    const elevM = map.groundOffset(x, z) * CITY_UNIT;
    assert.ok(Math.abs(elevM - 14.0) <= 0.15, `Area Colossei at (${x},${z}) is ${elevM.toFixed(2)} m, want 14.0 +/- 0.15 m`);
  }
  // No Area Colossei vertex intrudes deep inside the elevated Temple of Venus and Roma podium.
  for (const pt of plaza.rings[0]!) {
    const du = (pt[0] - f.cx) * f.u[0] + (pt[1] - f.cz) * f.u[1];
    assert.ok(du >= f.halfU - 0.5, `Area Colossei vertex [${pt}] intrudes into Temple podium (du=${du.toFixed(2)}, halfU=${f.halfU.toFixed(2)})`);
  }

  // Temple of Venus and Roma east retaining wall and corner stairs descend all the way to the 14.0 m square.
  const solids = citySolids();
  drawTempleVenusRoma(solids, map, tvr);
  const squareY = GROUND_Y + 14.0 / CITY_UNIT;
  let eastFootFaces = 0;
  for (const face of solids.faces) {
    for (const p of face.points) {
      const du = (p[0]! - f.cx) * f.u[0] + (p[2]! - f.cz) * f.u[1];
      if (du >= f.halfU - 1.5 && p[1]! <= squareY + 0.05) { eastFootFaces++; break; }
    }
  }
  assert.ok(eastFootFaces >= 20, `Temple east wall and corner stairs must reach the 14.0 m square (got ${eastFootFaces} foot faces)`);
});
