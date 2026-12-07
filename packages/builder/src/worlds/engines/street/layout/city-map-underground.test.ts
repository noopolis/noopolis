// Verifies generic underground station baking, real station dimensions/depths/entrances,
// cutawayBuilder reuse (ground stencil cavity/cap + multi-level sections), and underground
// train-on-track alignment sampled across straights, portals and platform dwells.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import { CITY_UNIT, compileProject, parseProjectWorld, validateSociety } from "@noopolis/model";
import { berlinSociety } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { cutawayBuilder } from "../../../shared/three/city-cutaway.ts";
import { asMesh } from "../../../shared/three/city-mesh.ts";
import { ENTRANCE_MAX_SHIFT } from "./city-entrance-settle.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { buildUndergroundStationVisit, undergroundStationId, undergroundStationsOf } from "./city-map-underground.ts";
import { cityTransit } from "./city-transit-data.ts";
import type { CityTransitFile } from "./city-transit-format.ts";
import { platformRailY, stationLineTracks } from "./city-transit-underground-track.ts";
import { describeScope } from "../view/street-scope-view.ts";
import { isVisibleUndergroundVehicle, undergroundStationRiders } from "../view/street-underground-riders.ts";

interface ServiceDef {
  mode: string;
  stops: { id: string; path: number[][] }[];
}

const BERLIN_TRANSIT_FILE = new URL("../../../../../../registry/cities/berlin/transit.json", import.meta.url);

describe("Underground metro station cutaway and track alignment", () => {
  const rawTransit = JSON.parse(readFileSync(BERLIN_TRANSIT_FILE, "utf8")) as CityTransitFile;
  const map = cityMap("berlin");
  const transit = cityTransit("berlin");
  const stations = undergroundStationsOf("berlin");
  const station = stations.find((s) => s.id === "alexanderplatz");

  it("matches baked station depth, platform lengths, small/large profiles and OSM entrance positions", () => {
    assert.ok(station, "baked Alexanderplatz underground station exists");
    const rawStation = rawTransit.stations?.find((s) => s.id === "alexanderplatz");
    assert.ok(rawStation, "raw transit.json contains Alexanderplatz station");

    const { building, shell } = buildUndergroundStationVisit(map, station);
    assert.equal(building.id, undergroundStationId("alexanderplatz"));
    const frame = building.frame;
    assert.ok(frame?.underground, "station PlaceFrame exposes underground cutaway metadata");

    // Depths match baked data to < 1 cm.
    assert.ok(Math.abs(frame.underground.depth * CITY_UNIT - rawStation.depthMetres) < 0.01);
    assert.ok(Math.abs((GROUND_Y - frame.underground.mezzanineY + 0.04) * CITY_UNIT - rawStation.mezzanineDepthMetres) < 0.02);
    for (let i = 0; i < rawStation.levels.length; i++) {
      const expectedY = GROUND_Y - rawStation.levels[i]!.depthMetres / CITY_UNIT;
      assert.ok(Math.abs((frame.levels[i] ?? 0) - expectedY) < 0.005, `level ${i} depth matches baked data`);
    }

    // Platform lengths, positions, depths and small vs large profile car widths match baked data.
    assert.equal(frame.underground.platforms.length, rawStation.platforms.length);
    const profiles = new Set<string>();
    const carWidths = new Map<string, number>();
    for (const rawPlat of rawStation.platforms) {
      profiles.add(rawPlat.profile);
      carWidths.set(rawPlat.profile, rawPlat.carWidthMetres);
      const built = frame.underground.platforms.find((p) => p.id === rawPlat.id);
      assert.ok(built, `built platform ${rawPlat.id} exists`);
      assert.ok(Math.abs(built.length * CITY_UNIT - rawPlat.lengthMetres) < 0.05, `${rawPlat.id} length matches`);
      assert.ok(Math.abs(built.width * CITY_UNIT - rawPlat.widthMetres) < 0.05, `${rawPlat.id} width matches`);
      assert.ok(Math.abs(built.railY - platformRailY(rawPlat.depthMetres)) < 0.005, `${rawPlat.id} rail depth matches`);
      assert.ok(Math.hypot(built.center[0] - rawPlat.center[0]!, built.center[1] - rawPlat.center[1]!) < 0.01, `${rawPlat.id} center matches`);
    }
    assert.ok(profiles.has("small") && profiles.has("large"), "pilot station demonstrates both small and large profiles");
    assert.ok((carWidths.get("large") ?? 0) > (carWidths.get("small") ?? 0), "large profile cars are wider than small profile");

    // All mapped OSM entrances match their baked coordinates exactly.
    assert.equal(rawStation.entrances.length, 9, "all 9 OSM Alexanderplatz entrances baked");
    assert.equal(frame.underground.entrances.length, rawStation.entrances.length);
    for (let i = 0; i < rawStation.entrances.length; i++) {
      const rawAt = rawStation.entrances[i]!.at;
      const builtAt = frame.underground.entrances[i]!;
      assert.ok(Math.hypot(builtAt[0] - rawAt[0]!, builtAt[1] - rawAt[1]!) < 0.005, `entrance ${i} position matches baked OSM node`);
    }
    assert.ok(shell.faces.length > 50, "earth cross-section shell has retaining walls, utilities and street entrances");
  });

  it("reuses city-cutaway cutawayBuilder for closed, 3/4 multi-level and plan cuts", () => {
    assert.ok(station);
    const { building, shell } = buildUndergroundStationVisit(map, station);
    const mesh = asMesh(shell);
    const cut = cutawayBuilder(mesh);

    // Closed cutaway produces null (no ground hole).
    assert.equal(cut(building, 0, 0, 0.78, false), null);

    // Open cutaway across every level and multiple camera yaws produces layers + ground stencil cavity & cap.
    for (let level = 0; level < building.plan.floors.length; level++) {
      for (const yaw of [0.4, 1.2, 2.5, -1.1]) {
        const res = cut(building, level, 1, yaw, false);
        assert.ok(res, `level ${level} yaw ${yaw} opened`);
        assert.ok(res.layers.length === 3, "reuses standard [open, front, roof] cutaway layers");
        assert.ok(res.mesh.faces.length > 80, `level ${level} has station fixtures and earth walls`);
        assert.equal(res.groundCut?.cavity.faces.length, 1, "3/4 cutaway stamps clean single ground-plane stencil opening");
        assert.equal(res.contours.length, 0, "underground cutaway avoids wireframe cage contours across the open pit");
      }
    }

    // Plan view cuts the top footprint with no overhang cap.
    const planCut = cut(building, 0, 1, 0, true);
    assert.ok(planCut?.groundCut?.cavity.faces.length);
    assert.equal(planCut?.groundCut?.cap.faces.length ?? 0, 0);
  });

  it("keeps underground U-Bahn trains squarely on their drawn station rails at real depths", () => {
    assert.ok(station && transit);
    const project = validateSociety(berlinSociety());
    const files = compileProject(project, liveSessionFiles);
    const sessionEntry = Object.entries(files).find(([name]) => name.endsWith("live-session.json"));
    assert.ok(sessionEntry);
    const session = JSON.parse(String(sessionEntry[1])) as { world: string };
    const simPath = session.world.startsWith("preview/") ? session.world : `preview/${session.world}`;
    const world = parseProjectWorld(files, files[simPath] ? simPath : session.world).world as { services?: Record<string, ServiceDef> };

    const lineIds = [...new Set(station.platforms.map((p) => p.lineId))];
    let sampledStationPoints = 0;
    const issues: string[] = [];

    for (const lineId of lineIds) {
      const svc = world.services?.[`line-${lineId}`];
      const decodedLine = transit.lines.find((l) => l.id === lineId);
      assert.ok(svc && decodedLine, `compiled service line-${lineId} exists`);
      const tracks = stationLineTracks(station, lineId, decodedLine.points);
      assert.ok(tracks, `station tracks computed for ${lineId}`);

      // Forward and reverse stops at Alexanderplatz must sit on distinct parallel tracks.
      const fwdStop = svc.stops.find((s) => s.id === "alexanderplatz");
      const revStop = svc.stops.find((s) => s.id === "alexanderplatz-r");
      assert.ok(fwdStop && revStop, `${lineId} has forward and reverse Alexanderplatz stops`);
      const fwdStart = fwdStop.path[0]!;
      const revStart = revStop.path[0]!;
      const sep = Math.hypot(fwdStart[1]! - revStart[1]!, fwdStart[3]! - revStart[3]!);
      assert.ok(sep >= 1.4, `${lineId} forward/reverse tracks separated across platform (sep=${sep.toFixed(2)}u)`);

      // Sample every segment waypoint & interpolated sub-points along the entire line.
      for (const stop of svc.stops) {
        for (let i = 0; i < stop.path.length; i++) {
          const wp = stop.path[i]!;
          const next = stop.path[i + 1];
          const pts: [number, number, number][] = [[wp[1]!, wp[2]!, wp[3]!]];
          if (next) {
            for (const frac of [0.25, 0.5, 0.75]) {
              pts.push([
                wp[1]! + (next[1]! - wp[1]!) * frac,
                wp[2]! + (next[2]! - wp[2]!) * frac,
                wp[3]! + (next[3]! - wp[3]!) * frac,
              ]);
            }
          }
          for (const [x, y, z] of pts) {
            if (y >= GROUND_Y - 0.5) issues.push(`${lineId}/${stop.id}: surfaced at y=${y.toFixed(2)}`);
            if (Math.abs(y - tracks.railY) > 0.015) {
              issues.push(`${lineId}/${stop.id}: y=${y.toFixed(3)} expected railY=${tracks.railY.toFixed(3)}`);
            }
            // Inside any platform of this line at Alexanderplatz, verify the train sits squarely on a drawn track!
            const inPlatform = station.platforms.some((p) => {
              if (p.lineId !== lineId) return false;
              const dx = x - p.center[0], dz = z - p.center[1];
              const along = Math.abs(dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw));
              const across = Math.abs(-dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw));
              return along <= (p.lengthMetres / (2 * CITY_UNIT)) - 0.5 && across <= (p.trackOffsetMetres / CITY_UNIT) + 3.0;
            });
            if (inPlatform) {
              sampledStationPoints++;
              const minLateral = Math.min(...tracks.drawnTracks.map((tr) => projectOnSegment([x, z], tr.a, tr.b).distance));
              if (minLateral > 0.03) {
                issues.push(`${lineId}/${stop.id} [${x.toFixed(1)},${z.toFixed(1)}]: off drawn station rail by ${minLateral.toFixed(3)}u`);
              }
            }
          }
        }
      }
    }

    assert.ok(sampledStationPoints >= 18, `sampled ${sampledStationPoints} underground station track poses`);
    assert.deepEqual(issues, [], `underground track alignment issues:\n  ${issues.slice(0, 10).join("\n  ")}`);
  }, 60_000);

  it("reveals underground trains inside the station envelope and places live riders across platforms and mezzanine", () => {
    assert.ok(station);
    const { building } = buildUndergroundStationVisit(map, station);
    const under = building.frame!.underground!;
    const u5Plat = under.platforms.find((p) => p.lineId === "u5")!;

    assert.equal(isVisibleUndergroundVehicle({ service: "line-u5", at: [u5Plat.center[0], u5Plat.railY, u5Plat.center[1]], underground: true }, under), true);
    assert.equal(isVisibleUndergroundVehicle({ service: "line-u5", at: [u5Plat.center[0] + 200, u5Plat.railY, u5Plat.center[1]], underground: true }, under), false);
    assert.equal(isVisibleUndergroundVehicle({ service: "line-u5", at: [u5Plat.center[0], u5Plat.railY, u5Plat.center[1]], underground: true }, undefined), false);

    const riders = undergroundStationRiders(
      under,
      [],
      [{ service: "line-u5", passengers: ["a", "b", "c"], at: [u5Plat.center[0], u5Plat.railY, u5Plat.center[1]] }],
      0.7,
      120,
    );
    assert.ok(riders.some((r) => Math.abs((r.at?.[1] ?? 0) - u5Plat.surfaceY) < 0.01), "riders stand on U5 platform surface");
    assert.ok(riders.some((r) => Math.abs((r.at?.[1] ?? 0) - under.mezzanineY) < 0.01), "riders walk on mezzanine floor");

    // Stepping to Ticket Hall (-4.0 m) hides deeper platform riders while keeping Ticket Hall riders visible.
    const mezOnly = undergroundStationRiders(
      under,
      [],
      [{ service: "line-u5", passengers: ["a", "b", "c"], at: [u5Plat.center[0], u5Plat.railY, u5Plat.center[1]] }],
      0.7,
      120,
      4.8,
    );
    assert.ok(!mezOnly.some((r) => Math.abs((r.at?.[1] ?? 0) - u5Plat.surfaceY) < 0.01), "U5 riders hidden on Ticket Hall cut");
    assert.ok(mezOnly.some((r) => Math.abs((r.at?.[1] ?? 0) - under.mezzanineY) < 0.01), "mezzanine riders stay visible");
  });

  it("exposes all 4 stacked levels, lit earth strata, live card counts and closed-street OSM entrances H..Q", () => {
    assert.ok(station);
    const { building, shell } = buildUndergroundStationVisit(map, station);
    assert.equal(building.plan.floors.length, 4, "4 distinct levels: U5, U8, U2, Ticket Hall");
    assert.deepEqual(building.frame?.levelNames, [
      "U5 Platform (-12.5 m)",
      "U8 Platform (-8.5 m)",
      "U2 Platform (-5.5 m)",
      "Ticket Hall (-4.0 m)",
    ]);

    // Lit earth strata shell has no flat-black void faces (all faces stay well above black; earth walls average > 0.45).
    const lums = shell.faces.map((f) => {
      const [r, g, b] = f.paint.rgb;
      return 0.299 * r + 0.587 * g + 0.114 * b;
    });
    const minShellLum = Math.min(...lums);
    const meanShellLum = lums.reduce((a, b) => a + b, 0) / lums.length;
    assert.ok(minShellLum > 0.20, `earth shell has no flat-black faces (min luminance ${minShellLum.toFixed(3)} > 0.20)`);
    assert.ok(meanShellLum > 0.45, `earth strata faces stay clearly lit (mean luminance ${meanShellLum.toFixed(3)} > 0.45)`);

    // Stepping to Ticket Hall clips the earth shell shallower than the full U5 cut and clears SVG perimeter overlay.
    const cut = cutawayBuilder(asMesh(shell));
    const u5Cut = cut(building, 0, 1, -0.65, false)!;
    const mezCut = cut(building, 3, 1, -0.65, false)!;
    assert.equal(u5Cut.perimeter.length, 0, "underground cutaway uses 3D rim curb instead of SVG perimeter overlay");
    const minYOf = (faces: typeof u5Cut.mesh.faces) => Math.min(...faces.flatMap((f) => f.points.map((p) => p[1] ?? 0)));
    assert.ok(minYOf(mezCut.mesh.faces) > minYOf(u5Cut.mesh.faces) + 2.0, "Ticket Hall cut stays shallower than full U5 cut");

    // Card subtitle matches the 4 levels and reports actual rider count instead of "No agents here".
    const scope = describeScope({
      target: building,
      projectName: "Berlin",
      districtBuildings: [],
      classic: false,
      stationPeople: 28,
    });
    assert.equal(scope.subtitle, "Underground station (U2, U8, U5) · 4 levels · 28 riders");

    // Closed street scene renders all 9 mapped entrances (H..Q) at their OSM spots, or the nearest clear spot (at most
    // ENTRANCE_MAX_SHIFT away) where the drawn stairwell would sit on a tram bed, a tree or a wall at the mapped node.
    const scene = cityMapScene(validateSociety(berlinSociety()), true, true);
    for (const ent of station.entrances) {
      const key = `@station/subway/${ent.id}`;
      const reg = scene.transit?.stations.get(key);
      assert.ok(reg, `closed street registers entrance ${ent.ref ?? ent.id}`);
      assert.ok(Math.hypot(reg.walk[0] - ent.at[0], reg.walk[2] - ent.at[1]) <= ENTRANCE_MAX_SHIFT, `entrance ${ent.ref} sits within reach of its OSM spot`);
      assert.ok((scene.mesh.owners.get(key)?.faces.length ?? 0) > 10, `entrance ${ent.ref} has drawn 3D stairwell structure`);
    }
  });
});
