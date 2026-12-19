// Verifies generic city-map cropping (`mapArea.crop: true`): nothing outside the declared polygon is drawn,
// simulated or routed; real building sizes, positions and viaduct heights stay intact; transit lines clip cleanly
// at the edge with trams on rails; and shared crop modules contain no city names.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "vitest";
import {
  CITY_UNIT, MAX_WORLD_UTF8_BYTES, compileProject, insideRing, parseProjectWorld, utf8ByteLength, validateSociety,
} from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { cityBackdrop } from "../three/city-backdrop.ts";
import { clipLine, clipPolygonPieces } from "./city-map-clip.ts";
import { blockCropArea, corridorCropRing } from "./city-map-block-crop.ts";
import { cityMapFor, cropCityMap, croppedMapInfo } from "./city-map-crop.ts";
import { cityMap } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { pointInRing, projectOnSegment } from "./city-map-plane.ts";
import { drawnRailPoints } from "./city-rail-drawn.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
import type { Point2 } from "./street-path-types.ts";

function distToRing(p: Point2, ring: readonly Point2[]): number {
  if (pointInRing(p, ring)) return 0;
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const d = projectOnSegment(p, ring[i]!, ring[(i + 1) % ring.length]!).distance;
    if (d < best) best = d;
  }
  return best;
}

describe("generic city map cropping", () => {
  test("shared crop and clip modules contain no hardcoded city names", () => {
    const files = ["./city-map-clip.ts", "./city-map-crop.ts", "./city-map-block-crop.ts", "./city-transit-crop.ts"];
    for (const rel of files) {
      const src = readFileSync(new URL(rel, import.meta.url), "utf8");
      assert.doesNotMatch(src, /\b(amsterdam|berlin|paris|tokyo|florence|rome|athens|alexanderplatz)\b/i, rel);
    }
  });

  test("clipLine and clipPolygonPieces work on both convex and concave polygons", () => {
    const lShape: Point2[] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
    const runs = clipLine([[-2, 6], [12, 6]], lShape);
    assert.equal(runs.length, 1);
    assert.ok(Math.abs(runs[0]![0]![0] - 0) < 1e-6 && Math.abs(runs[0]![1]![0] - 4) < 1e-6);
    const pieces = clipPolygonPieces([[-1, -1], [11, -1], [11, 11], [-1, 11]], lShape);
    assert.equal(pieces.length, 1);
    assert.ok(pieces[0]!.every((p) => distToRing(p, lShape) < 1e-4));
  });

  test("inline polygon mapArea crops any city cleanly without modifying the full decoded map", () => {
    const full = cityMap("amsterdam");
    const ring: Point2[] = [[-80, -80], [80, -80], [80, 80], [-80, 80]];
    const cropped = cropCityMap(full, ring);
    assert.ok(cropped.buildings.length > 10 && cropped.buildings.length < full.buildings.length / 4);
    assert.ok(croppedMapInfo(cropped)?.cropped);
    assert.equal(croppedMapInfo(full), undefined);
    for (const b of cropped.buildings) {
      assert.equal(cropped.buildings[b.index], b, "dense building index");
      if (b.partOf !== undefined) assert.ok(cropped.buildings[b.partOf], "valid remapped partOf");
      for (const p of b.parts ?? []) assert.equal(cropped.buildings[p]?.partOf, b.index, "valid remapped parts");
      if (b.partOf === undefined) {
        for (const pt of b.rings[0] ?? []) assert.ok(insideRing(pt, ring), "top-level building vertex inside crop");
      }
    }
  });
});

describe("Alexanderplatz, Berlin cropped preset", () => {
  const project = validateSociety(registryDocument("society/berlin-alexanderplatz"));
  const fullMap = cityMap("berlin");
  const map = cityMapFor("berlin", project.mapArea);
  const meta = croppedMapInfo(map);
  const outline = meta?.outline ?? [];

  test("crops map geometry, backdrop tiles and landmarks strictly inside the declared area", () => {
    assert.ok(meta?.cropped, "preset resolves to a cropped CityMap");
    assert.ok(meta.areaRatio > 0.03 && meta.areaRatio < 0.12, `areaRatio ${meta.areaRatio}`);
    assert.ok(map.buildings.length < fullMap.buildings.length * 0.1, "far fewer buildings than full Berlin");
    assert.ok(map.ways.length < fullMap.ways.length * 0.15, "far fewer ways than full Berlin");

    for (const b of map.buildings) {
      if (b.partOf === undefined) {
        for (const pt of b.rings[0] ?? []) assert.ok(distToRing(pt, outline) <= 0.05, "building outside area");
      }
    }
    for (const rings of map.water) {
      for (const pt of rings[0] ?? []) assert.ok(distToRing(pt, outline) <= 0.05, "water outside area");
    }
    for (const c of map.cover) {
      for (const pt of c.rings[0] ?? []) assert.ok(distToRing(pt, outline) <= 0.05, "cover outside area");
    }
    for (const w of map.ways) {
      for (const pt of w.points) assert.ok(distToRing(pt, outline) <= 0.05, "way outside area");
    }
    for (const r of map.rails) {
      for (const pt of r.points) assert.ok(distToRing(pt, outline) <= 0.05, "rail outside area");
    }
    for (const t of map.trees) assert.ok(insideRing(t, outline), "tree outside area");
    for (const s of map.stops) assert.ok(insideRing(s.at, outline), "stop outside area");
    for (const f of map.furniture) assert.ok(insideRing(f.at, outline), "furniture outside area");

    const layout = cityMapLayout(project);
    const backdrop = cityBackdrop(map, layout.skip);
    while (backdrop.tiles.prepare && !backdrop.tiles.prepare());
    let tiles = 0;
    for (const [levelIdx, level] of backdrop.tiles.levels.entries()) {
      for (let row = 0; row < Math.ceil(backdrop.tiles.depth / level.size); row++) {
        for (let col = 0; col < Math.ceil(backdrop.tiles.width / level.size); col++) {
          if (!level.box(col, row)) continue;
          tiles++;
          const tile = level.build(col, row);
          const maxSlack = levelIdx === 1 ? 0.05 : 4.5;
          for (let i = 0; i < tile.flats.length; i += 6) {
            assert.ok(distToRing([tile.flats[i]!, tile.flats[i + 2]!], outline) <= maxSlack, `level ${levelIdx} flat vertex inside area`);
          }
          if (tile.ground) {
            for (let i = 0; i < tile.ground.length; i += 7) {
              assert.ok(distToRing([tile.ground[i]!, tile.ground[i + 2]!], outline) <= maxSlack, `level ${levelIdx} ground vertex inside area`);
            }
          }
          if (tile.facades) {
            for (let i = 0; i < tile.facades.length; i += 10) {
              assert.ok(distToRing([tile.facades[i]!, tile.facades[i + 2]!], outline) <= maxSlack, `level ${levelIdx} facade vertex inside area`);
            }
          }
        }
      }
    }
    assert.ok(tiles > 20 && tiles < 250, `compact backdrop tile count: ${tiles}`);
    for (const lm of layout.landmarks) {
      assert.ok(distToRing([lm.at[0], lm.at[2]], outline) <= 1.0, `landmark ${lm.name} inside area`);
    }
  });

  test("preserves real building sizes, positions and elevated Stadtbahn viaduct heights", () => {
    const city = cityById("berlin");
    const scene = cityMapScene(project);
    const mustMatch = ["Berliner Fernsehturm", "Rotes Rathaus", "St. Marienkirche", "Berliner Dom", "Altes Museum"];
    for (const name of mustMatch) {
      const fullB = fullMap.buildings.find((b) => b.name === name && !b.hidden && b.partOf === undefined);
      const cropB = map.buildings.find((b) => b.name === name && !b.hidden && b.partOf === undefined);
      assert.ok(fullB && cropB, `${name} present in both full and cropped maps`);
      assert.deepEqual(cropB.centre, fullB.centre, `${name} keeps exact real coordinates`);
      assert.equal(cropB.top, fullB.top, `${name} keeps exact real mapped height`);
      assert.deepEqual(cropB.rings, fullB.rings, `${name} keeps exact real footprint`);
    }
    const tower = scene.buildings.get("fernsehturm");
    const dom = scene.buildings.get("berliner-dom");
    const rathaus = scene.buildings.get("rotes-rathaus");
    assert.ok(tower && dom && rathaus, "key landmarks placed as scene buildings");
    const towerHeightM = (tower.shell.base + tower.shell.height) * CITY_UNIT;
    const domHeightM = (dom.shell.base + dom.shell.height) * CITY_UNIT;
    assert.ok(towerHeightM >= 360 && towerHeightM <= 375, `Fernsehturm real height: ${towerHeightM.toFixed(1)} m`);
    assert.ok(domHeightM >= 92 && domHeightM <= 105, `Berliner Dom real height: ${domHeightM.toFixed(1)} m`);
    // Real distance between Fernsehturm and Berliner Dom is ~600 m (~250 scene units).
    const towerToDomM = Math.hypot(tower.x - dom.x, tower.z - dom.z) * CITY_UNIT;
    assert.ok(towerToDomM > 540 && towerToDomM < 660, `real Fernsehturm-to-Dom distance: ${towerToDomM.toFixed(0)} m`);
    assert.ok(city.areas.some((a) => a.id === "alexanderplatz"), "alexanderplatz area declared in Berlin registry");

    const fullElev = cityRailElevation(fullMap);
    const cropElev = cityRailElevation(map);
    assert.equal(cropElev.hasElevated, true, "Stadtbahn viaduct stays elevated in cropped piece");
    for (let i = 0; i < map.rails.length; i++) {
      const r = map.rails[i]!;
      if (r.kind !== "rail" || (r.flags & WAY_TUNNEL) || r.points.length < 2) continue;
      const mid = r.points[Math.floor(r.points.length / 2)]!;
      assert.ok(Math.abs(cropElev.railYAt(i, mid[0], mid[1]) - fullElev.trackYAt(mid[0], mid[1])) < 0.05, "viaduct height matches full Berlin");
    }
  });

  test("clips transit, road traffic, walk graph, scenery trains and crowd routing inside the area", () => {
    const transit = resolveCityTransit(project);
    assert.ok(transit && transit.lines.length >= 10, "real transit lines serve the piece");
    for (const mode of ["train", "subway", "tram", "bus"]) {
      assert.ok(transit.lines.some((l) => l.mode === mode), `runs ${mode}`);
    }
    for (const uLine of ["u2", "u5", "u8"]) {
      assert.ok(transit.lines.some((l) => l.id === uLine), `runs underground line ${uLine}`);
    }
    assert.ok(transit.lines.some((l) => l.stops.some((s) => s.edge)), "clipped lines carry edge entry/exit portals");
    const uAlex = transit.stations?.find((s) => s.id === "alexanderplatz");
    assert.ok(uAlex && uAlex.entrances.length >= 4, "U Alexanderplatz underground station and street entrances included");

    const files = compileProject(project, liveSessionFiles);
    const rawSession = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
    assert.ok(rawSession, "compiled live session");
    const session = JSON.parse(String(rawSession)) as {
      world: string;
      warnings: string[];
      transitLines?: Record<string, { mode: string; underground?: boolean }>;
      transitEdgeStops?: Record<string, string[]>;
      trafficPlaces?: Record<string, { at: [number, number, number] }>;
      trafficSignals?: { at: [number, number, number] }[];
    };
    assert.deepEqual(session.warnings, [], "no compile warnings");
    const simPath = session.world.startsWith("preview/") ? session.world : "preview/" + session.world;
    const simfile = String(files[simPath] ?? files[session.world]);
    assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, "compiled Simfile under 1 MB");
    assert.ok(utf8ByteLength(simfile) < 250_000, `compact cropped Simfile: ${utf8ByteLength(simfile)} bytes`);

    const { world } = parseProjectWorld(files, simPath);
    const navNodes = (world.navigation?.nodes ?? []) as number[][];
    assert.ok(navNodes.length > 50, "walk and road navigation graph built");
    for (const node of navNodes) {
      assert.ok(distToRing([node[0]!, node[2]!], outline) <= 1.2, "navigation node stays inside area");
    }

    // Trams ride the lines the tracks are drawn along, curves and all (city-rail-drawn.ts).
    const tramRails = map.rails.filter((r) => r.kind === "tram" && !(r.flags & WAY_TUNNEL)).map((r) => drawnRailPoints(map.rails, r));
    const railDist = (x: number, z: number): number => {
      let best = Infinity;
      for (const points of tramRails) {
        for (let i = 0; i + 1 < points.length; i++) {
          const d = projectOnSegment([x, z], points[i]!, points[i + 1]!).distance;
          if (d < best) best = d;
        }
      }
      return best;
    };

    const services = (world.services ?? {}) as Record<string, { stops?: { path?: number[][] }[] }>;
    for (const [serviceId, svc] of Object.entries(services)) {
      const lineMeta = session.transitLines?.[serviceId];
      for (const stop of svc.stops ?? []) {
        for (const kf of stop.path ?? []) {
          const [, x, , z] = kf;
          assert.ok(distToRing([x!, z!], outline) <= 1.2, `${serviceId} stays inside cropped area`);
          if (lineMeta?.mode === "tram") {
            assert.ok(railDist(x!, z!) <= 0.1, `${serviceId} stays on drawn tram rails`);
          }
        }
      }
    }

    for (const tp of Object.values(session.trafficPlaces ?? {})) {
      assert.ok(distToRing([tp.at[0], tp.at[2]], outline) <= 1.2, "traffic place inside area");
    }
    for (const sig of session.trafficSignals ?? []) {
      assert.ok(distToRing([sig.at[0], sig.at[2]], outline) <= 1.2, "traffic signal inside area");
    }

    const scene = cityMapScene(project);
    assert.ok((scene.scenery?.length ?? 0) >= 1, "scenery trains run on clipped Stadtbahn tracks");
    for (const train of scene.scenery ?? []) {
      for (let d = 0; d <= train.path.length; d += 8) {
        const [x, , z] = train.path.atDistance(d).at;
        assert.ok(distToRing([x!, z!], outline) <= 1.2, `${train.id} stays inside area`);
      }
    }
  });
});

describe("Almagro couple 1-block + Dia supermarket crop", () => {
  test("corridorCropRing and blockCropArea wrap a start block, connecting corridor and end block", () => {
    const ring = corridorCropRing([[0, 0], [100, 0], [200, 20]], { startPad: 40, endPad: 30, corridorHalfWidth: 15 });
    assert.ok(ring.length >= 12);
    for (const pt of [[0, 0], [100, 0], [200, 20]] as Point2[]) assert.ok(pointInRing(pt, ring));
    assert.ok(!pointInRing([100, 40], ring), "outside corridor width");
    const area = blockCropArea(cityById("buenos-aires-almagro"), [[-279.4, 317.4], [-3, 163], [164.6, 148.4]], { startPad: 56, endPad: 36, corridorHalfWidth: 18 });
    assert.ok("polygon" in area && area.crop === true && area.polygon.length >= 12);
  });

  test("crops scene-covid-couple to Palacio Raggio's block, connecting street and Dia while keeping full Almagro intact", () => {
    const project = validateSociety(registryDocument("society/scene-covid-couple"));
    const full = cityMap("buenos-aires-almagro");
    const map = cityMapFor("buenos-aires-almagro", project.mapArea);
    const meta = croppedMapInfo(map);
    assert.ok(meta?.cropped, "scene-covid-couple resolves to a cropped CityMap");
    assert.equal(croppedMapInfo(full), undefined, "full buenos-aires-almagro stays uncropped");
    assert.ok(full.buildings.length > 15_000, "full Almagro keeps all its buildings");
    assert.ok(map.buildings.length < 120, `tight single-block Almagro has ${map.buildings.length} buildings`);

    const layout = cityMapLayout(project);
    for (const id of ["home-mara-julian", "home-sosa", "home-nico", "dia-market"]) {
      assert.ok(layout.placed.some((p) => p.site.place.id === id), `${id} placed inside cropped area`);
    }
    const dia = layout.placed.find((p) => p.site.place.id === "dia-market")!;
    const mara = layout.placed.find((p) => p.site.place.id === "home-mara-julian")!;
    const diaDistM = Math.hypot(dia.entrance[0] - mara.entrance[0], dia.entrance[2] - mara.entrance[2]) * CITY_UNIT;
    assert.ok(diaDistM > 5 && diaDistM < 80, `Dia supermarket sits right near Mara's building (${diaDistM.toFixed(1)} m)`);
    for (const id of ["home-mara-julian", "home-sosa", "home-nico"]) {
      const origin = layout.placed.find((p) => p.site.place.id === id)!;
      assert.ok(layout.streetPaths.walk.paths(origin.entrance)?.to(dia.entrance)?.length, `walk route connects ${id} to dia-market`);
    }
    const backdrop = cityBackdrop(map, layout.skip);
    while (backdrop.tiles.prepare && !backdrop.tiles.prepare());
    let tiles = 0;
    for (const level of backdrop.tiles.levels) {
      for (let row = 0; row < Math.ceil(backdrop.tiles.depth / level.size); row++) {
        for (let col = 0; col < Math.ceil(backdrop.tiles.width / level.size); col++) {
          if (level.box(col, row)) tiles++;
        }
      }
    }
    assert.ok(tiles >= 1 && tiles < 30, `compact single-block Almagro backdrop tile count: ${tiles}`);
  });
});
