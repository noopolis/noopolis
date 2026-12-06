import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { compileProject, MAX_WORLD_UTF8_BYTES, utf8ByteLength, validateSociety } from "@noopolis/model";
import { tokyoSociety } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { floorCut } from "../../../shared/layout/footprint-cells.ts";
import { planFootprint } from "../../../shared/layout/footprint-plan.ts";
import { BackdropIndex } from "../three/city-backdrop-index.ts";
import { drawBuildings } from "../three/city-backdrop-buildings.ts";
import { BackdropSink, FacadeSink } from "../three/city-backdrop-sink.ts";
import { DetailIndex } from "../three/city-detail-index.ts";
import { drawRailViaducts } from "../three/city-rail-viaduct.ts";
import { trainShedBodies } from "../three/city-train-sheds.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { landmarkTrackElevation, mapLandmark } from "./city-map-landmarks.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { GROUND_Y, RESIDENT_SCALE, TRACK_Y, VIADUCT_TRACK_Y } from "./city-map-levels.ts";
import { ringCentre } from "./city-map-plane.ts";
import { passingTrains } from "./city-map-trains.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import { TOKYO_STATION_LOOK } from "./skin-tokyo-landmarks.ts";
import {
  findTokyoStation, GRANROOF_NAME, GRANTOKYO_NORTH_NAME, TS_DOME_TOP, TS_EAVE, TS_TOWER_TOP, TS_VIADUCT_S0,
  TS_VIADUCT_S1, TS_VIADUCT_T0, TS_VIADUCT_T1, TS_VIADUCT_Y,
  tokyoStationBounds, tokyoStationFrame, tokyoStationSkip, tokyoStationTrackElevation,
} from "./tokyo-landmark-station-frame.ts";
import { TOKYO_STATION, drawTokyoStation } from "./tokyo-landmark-station.ts";

const map = cityMap("tokyo");
const station = findTokyoStation(map)!;

describe("Tokyo Station landmark", () => {
  it("resolves from the Tokyo map with Marunouchi wings, twin domes and central entrance frame", () => {
    assert.ok(station, "Tokyo Station Marunouchi resolves on the map");
    assert.equal(mapLandmark(map, station), TOKYO_STATION);
    const f = tokyoStationFrame(station);
    assert.ok(f.u[1] > 0.8, "u axis points south along Marunouchi");
    assert.ok(f.v[0] < -0.8, "v axis points west toward Marunouchi Station Square");
    assert.ok(Math.abs(f.u[0] * f.v[0] + f.u[1] * f.v[1]) < 1e-6, "u and v are orthogonal");
    const domeSepM = (f.southS - f.northS) * CITY_UNIT;
    assert.ok(domeSepM >= 180 && domeSepM <= 215, "North and South Domes ~198 m apart (" + domeSepM.toFixed(1) + " m)");
    assert.ok(f.spineWest > f.spineEast + 5, "Marunouchi brick spine has real depth");
    assert.equal(Math.round(TS_DOME_TOP * CITY_UNIT), 46);
    assert.equal(Math.round(TS_VIADUCT_Y * CITY_UNIT * 10) / 10, 7.2);
  });

  it("skips colliding station fragments and broken tower stub while keeping named neighbouring towers", () => {
    const skipped = new Set(tokyoStationSkip(map, station));
    const granRoof = map.buildings.find((b) => b.name === GRANROOF_NAME);
    const northTower = map.buildings.find((b) => b.name === GRANTOKYO_NORTH_NAME);
    assert.ok(granRoof && skipped.has(granRoof.index), "replaces flat GranRoof slab");
    assert.ok(northTower && skipped.has(northTower.index), "replaces 5 m GranTokyo North Tower stub");
    for (const part of northTower.parts ?? []) assert.ok(skipped.has(part), "skips GranTokyo North Tower stub part");
    const southTower = map.buildings.find((b) => b.name === "グラントウキョウサウスタワー");
    const jpTower = map.buildings.find((b) => b.name === "JPタワー");
    const maruBldg = map.buildings.find((b) => b.name === "丸の内ビルディング");
    assert.ok(southTower && !skipped.has(southTower.index), "keeps GranTokyo South Tower");
    assert.ok(jpTower && !skipped.has(jpTower.index), "keeps JP Tower");
    assert.ok(maruBldg && !skipped.has(maruBldg.index), "keeps Marunouchi Building");
  });

  it("builds Marunouchi brick wings, twin domes, plaza, elevated platforms, GranRoof and North Tower", () => {
    const s = citySolids();
    const returnedTop = drawTokyoStation(s, map, station);
    const f = tokyoStationFrame(station);
    assert.ok(s.faces.length > 600, "rich architectural face count (" + s.faces.length + ")");
    assert.ok(Math.abs(returnedTop - (GROUND_Y + TS_DOME_TOP)) < 0.05, "returns dome peak for label anchor");
    let minS = Infinity, maxS = -Infinity, minT = Infinity, maxT = -Infinity, maxY = 0;
    let northDomeHigh = 0, southDomeHigh = 0, granRoofFaces = 0, platformFaces = 0;
    for (const face of s.faces) {
      let fMaxY = 0, sumS = 0, sumT = 0;
      for (const p of face.points) {
        assert.ok(p.every(Number.isFinite));
        const [ps, pt] = f.fromWorld(p[0] ?? 0, p[2] ?? 0);
        minS = Math.min(minS, ps);
        maxS = Math.max(maxS, ps);
        minT = Math.min(minT, pt);
        maxT = Math.max(maxT, pt);
        fMaxY = Math.max(fMaxY, p[1] ?? 0);
        maxY = Math.max(maxY, p[1] ?? 0);
        sumS += ps;
        sumT += pt;
      }
      const cs = sumS / face.points.length, ct = sumT / face.points.length;
      if (Math.abs(cs - f.northS) < 8 && Math.abs(ct - f.domeT) < 8) northDomeHigh = Math.max(northDomeHigh, fMaxY);
      if (Math.abs(cs - f.southS) < 8 && Math.abs(ct - f.domeT) < 8) southDomeHigh = Math.max(southDomeHigh, fMaxY);
      if (ct < -47 && ct > -64 && fMaxY > GROUND_Y + 5 && fMaxY < GROUND_Y + 12) granRoofFaces++;
      if (ct >= -46 && ct <= 33 && Math.abs(fMaxY - (GROUND_Y + TS_VIADUCT_Y + 0.32)) < 0.08) platformFaces++;
    }
    assert.ok((maxS - minS) * CITY_UNIT >= 420, "N-S station complex spans at least 420 m");
    assert.ok((maxT - minT) * CITY_UNIT >= 280, "Marunouchi Plaza through Yaesu spans at least 280 m");
    assert.ok(northDomeHigh > GROUND_Y + TS_EAVE + 8, "North Dome rises well above Marunouchi cornice");
    assert.ok(southDomeHigh > GROUND_Y + TS_EAVE + 8, "South Dome rises well above Marunouchi cornice");
    assert.ok(granRoofFaces >= 30, "Yaesu GranRoof white membrane canopy faces (" + granRoofFaces + ")");
    assert.ok(platformFaces >= 20, "elevated JR island platform faces (" + platformFaces + ")");
    assert.ok(maxY >= GROUND_Y + TS_TOWER_TOP - 1, "GranTokyo North Tower rises to ~205 m");
  });

  it("elevates JR station tracks to +7.2 m and lifts Tokyo train canopies onto the elevated platform deck", () => {
    const elev = landmarkTrackElevation(map);
    assert.ok(elev, "Tokyo declares an elevated station track profile");
    const f = tokyoStationFrame(station);
    const [vx, vz] = f.toWorld(0, 12);
    const yStation = elev(vx, vz) ?? TRACK_Y;
    assert.ok(Math.abs(yStation - (GROUND_Y + TS_VIADUCT_Y)) < 0.05, "elevated +7.2 m across station viaduct");
    assert.equal(tokyoStationTrackElevation(map, 600, 600), undefined, "returns undefined far from station");
    const trains = passingTrains(map);
    assert.equal(trains.length, 6);
    for (const tr of trains) {
      const stopY = tr.path.atDistance(tr.stop).at[1]!;
      assert.ok(stopY >= GROUND_Y + TS_VIADUCT_Y - 0.05, tr.id + " stops on elevated +7.2 m viaduct deck");
    }
    const bodies = trainShedBodies(map);
    assert.ok(bodies.length >= 1, "builds elevated Tokyo island platform canopies");
    let minY = Infinity, maxY = 0;
    for (const face of bodies[0]!.mesh.faces) {
      for (const p of face.points) {
        minY = Math.min(minY, p[1] ?? 0);
        maxY = Math.max(maxY, p[1] ?? 0);
      }
    }
    assert.ok(minY >= GROUND_Y + TS_VIADUCT_Y, "canopy columns stand on elevated platform deck (" + minY.toFixed(2) + ")");
    assert.ok(maxY >= GROUND_Y + TS_VIADUCT_Y + 2.3, "canopy roofs clear trains cleanly (" + maxY.toFixed(2) + ")");
  });

  it("plans three walkable floors with lifts, gates, platforms and sensible staff placement under 1 MB Simfile", () => {
    const project = validateSociety(tokyoSociety());
    const layout = cityMapLayout(project);
    const placed = layout.placed.find((p) => p.site.place.id === "tokyo-station");
    assert.ok(placed?.footprint, "tokyo-station has a planned footprint");
    const floors = placed.footprint.floors();
    assert.equal(floors.length, 3, "3 levels: 1F Concourse & Gates, 2F Operations & Hotel, 3F Elevated Platforms");
    const busRoom = floors[0]?.find((r) => r.name === "Marunouchi Bus Dispatch");
    assert.ok(busRoom, "Marunouchi Bus Dispatch on 1F Concourse");
    assert.deepEqual(busRoom.people.map((p) => p.name), ["Osamu Shimizu"]);
    const opsRoom = floors[1]?.find((r) => r.name === "JR Dispatch & Operations");
    assert.ok(opsRoom, "JR Dispatch & Operations on 2F Mezzanine");
    assert.deepEqual(opsRoom.people.map((p) => p.name).sort(), ["Kenji Takahashi", "Ryo Yoshida", "Takashi Watanabe"]);

    const own = TOKYO_STATION.plan(map, station, []);
    const { frame } = planFootprint({
      rings: station.rings, door: station.rings[0]?.[0] ?? station.centre, base: 0.34, eave: own.eave, kind: "office",
      scale: RESIDENT_SCALE, floors: own.floors, spare: own.spare, storeys: own.storeys, rows: 2,
      ...(own.fill !== undefined && { fill: own.fill }), ...(own.levels && { levels: own.levels }),
      ...(own.ceilings && { ceilings: own.ceilings }), ...(own.lifts && { lifts: own.lifts }),
      axis: own.axis, hall: own.hall, fixtures: own.fixtures,
    });
    const viaductY = GROUND_Y + TS_VIADUCT_Y;
    assert.ok((frame.ceilings?.[1] ?? Infinity) < viaductY - 0.15, "2F ceiling stays below +7.2 m viaduct");
    assert.ok(Math.abs((frame.levels[2] ?? 0) + 0.014 + 0.136 - viaductY) < 0.02, "3F platform deck aligns with +7.2 m viaduct");
    assert.ok((frame.lifts?.length ?? 0) >= 2, "declares lifts connecting all 3 levels");
    for (const lift of frame.lifts ?? []) {
      assert.deepEqual([...lift.floors], [0, 1, 2]);
      assert.ok(inFootprint(lift.at, frame.rings), "lift " + lift.id + " sits inside footprint");
    }
    assert.equal(frame.fixtures?.length, 3);
    for (const [idx, fx] of (frame.fixtures ?? []).entries()) {
      assert.ok(fx.faces.length > 0, "floor " + idx + " has fixture faces");
      assert.ok(fx.labels.length > 0, "floor " + idx + " has fixture labels");
      for (const face of fx.faces) {
        for (const pt of face.points) {
          assert.ok(inFootprint([pt[0] ?? 0, pt[2] ?? 0], frame.rings), "floor " + idx + " fixture stays inside footprint");
        }
      }
    }

    // Compiled Simfile stays strictly under the 1 MB budget with zero warnings.
    const files = compileProject(project, liveSessionFiles);
    const session = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
    const { world, warnings } = JSON.parse(String(session)) as { world: string; warnings: string[] };
    const simfile = String(files[world.startsWith("preview/") ? world : "preview/" + world] ?? files[world] ?? "");
    const bytes = utf8ByteLength(simfile);
    assert.equal(warnings.length, 0, "no compilation warnings");
    assert.ok(bytes > 0 && bytes <= MAX_WORLD_UTF8_BYTES, "Simfile under 1 MB (" + bytes + " bytes)");
  });

  it("draws as itself when opened for a visit and in backdrop tiles", () => {
    const visits = mapVisits(map, new Set());
    const opened = visits.open(mapBuildingId(station.index));
    assert.ok(opened?.building.frame, "opens for a visit");
    assert.equal(opened.building.plan.floors.length, 3, "visit uses the 3-level floor program");
    assert.ok(opened.shell.faces.length > 600, "visit shell draws full Tokyo Station landmark");

    const index = new BackdropIndex(map, new Set());
    while (!index.prepare());
    const granRoof = map.buildings.find((b) => b.name === GRANROOF_NAME)!;
    const northTower = map.buildings.find((b) => b.name === GRANTOKYO_NORTH_NAME)!;
    const northTowerPart = map.buildings[northTower.parts![0]!]!;
    assert.ok(index.skip.has(granRoof.index), "BackdropIndex skips fragments replaced by unplaced landmark in house tiles");
    assert.equal(index.drawsHouse(granRoof), false, "house tiles skip GranRoof replaced by unplaced landmark");
    assert.equal(index.drawsHouse(northTowerPart), false, "house tiles skip GranTokyo North Tower stub replaced by unplaced landmark");
    assert.equal(index.drawsBlock(granRoof), true, "far-zoom blocks tiles keep GranRoof when Tokyo Station is unplaced");
    assert.equal(index.drawsBlock(northTowerPart), true, "far-zoom blocks tiles keep GranTokyo North Tower when Tokyo Station is unplaced");
    const bounds = tokyoStationBounds(map, station);
    assert.ok(bounds[1] > station.box[1] + 50, "expanded landmark bounds cover Yaesu side for tile culling");

    const sink = new BackdropSink(1 << 16), facades = new FacadeSink(1 << 12), spans = new Map();
    drawBuildings(sink, { facades, red: index.red, spans }, [station], [], index.outlineOf, {}, map);
    assert.ok(sink.floats > 6000, "backdrop house tile draws bespoke Tokyo Station model (" + sink.floats + " floats)");
  });

  it("integrates with the shared viaduct trackDeck without duplicate decks/platforms, seats ballast below sleepers and rails at VIADUCT_TRACK_Y", () => {
    const f = tokyoStationFrame(station);
    const elev = cityRailElevation(map);
    const [cx, cz] = f.toWorld(0, 0);
    assert.equal(elev.inLandmarkDeck(cx, cz), true, "elev.inLandmarkDeck covers Tokyo Station viaduct deck");

    // All 10 station platform centres lie inside inLandmarkDeck, so drawRailViaducts emits zero duplicate platform tops.
    const stationPlatformIndices: number[] = [];
    for (let ci = 0; ci < map.cover.length; ci++) {
      const cover = map.cover[ci]!;
      if (cover.kind !== "platform") continue;
      const [pcx, pcz] = ringCentre(cover.rings[0] ?? []);
      const [ps, pt] = f.fromWorld(pcx, pcz);
      if (ps >= TS_VIADUCT_S0 && ps <= TS_VIADUCT_S1 && pt >= TS_VIADUCT_T0 && pt <= TS_VIADUCT_T1) {
        stationPlatformIndices.push(ci);
        const bcx = (cover.box[0] + cover.box[1]) / 2, bcz = (cover.box[2] + cover.box[3]) / 2;
        assert.equal(elev.inLandmarkDeck(bcx, bcz), true, "platform cover " + ci + " is covered by inLandmarkDeck");
      }
    }
    assert.ok(stationPlatformIndices.length >= 10, "found at least 10 elevated station platforms");

    const detail = new DetailIndex(map);
    const platSink = new BackdropSink(1 << 12);
    drawRailViaducts(platSink, map, [], stationPlatformIndices, detail);
    assert.equal(platSink.floats, 0, "drawRailViaducts emits zero duplicate platforms inside Tokyo Station trackDeck");

    // Check interior rail segments (well inside deck bounds) emit zero duplicate viaduct deck from drawRailViaducts.
    const interiorRails: number[] = [];
    for (let ri = 0; ri < map.rails.length; ri++) {
      const r = map.rails[ri]!;
      if (r.kind !== "rail" || r.points.length < 2) continue;
      const insideAll = r.points.every(([x, z]) => {
        const [s, t] = f.fromWorld(x, z);
        return s >= TS_VIADUCT_S0 + 2 && s <= TS_VIADUCT_S1 - 2 && t >= TS_VIADUCT_T0 + 1 && t <= TS_VIADUCT_T1 - 1;
      });
      if (insideAll) interiorRails.push(ri);
    }
    assert.ok(interiorRails.length > 0, "found interior station rails");
    const deckSink = new BackdropSink(1 << 12);
    drawRailViaducts(deckSink, map, interiorRails, [], detail);
    assert.equal(deckSink.floats, 0, "drawRailViaducts emits zero duplicate viaduct deck inside Tokyo Station");

    // Check ballast sits strictly below detail sleepers (3.229) and rails sit at VIADUCT_TRACK_Y (3.30).
    const probe = citySolids();
    probe.box(0, 0, 0, 1, 1, 1, TOKYO_STATION_LOOK.ballast);
    const ballastTopCss = probe.faces[0]!.paint.css;
    probe.face([[0, 0, 0], [1, 0, 0], [1, 0, 1]], TOKYO_STATION_LOOK.rail, 0.95);
    const railCss = probe.faces.at(-1)!.paint.css;
    const s = citySolids();
    drawTokyoStation(s, map, station);
    let maxBallastY = -Infinity, maxRailY = -Infinity, minRailY = Infinity, ballastFaces = 0, railFaces = 0;
    for (const face of s.faces) {
      if (face.paint.css === ballastTopCss) {
        ballastFaces++;
        for (const p of face.points) maxBallastY = Math.max(maxBallastY, p[1] ?? 0);
      }
      if (face.paint.css === railCss) {
        railFaces++;
        for (const p of face.points) {
          maxRailY = Math.max(maxRailY, p[1] ?? 0);
          minRailY = Math.min(minRailY, p[1] ?? 0);
        }
      }
    }
    assert.ok(ballastFaces > 0, "emits viaduct ballast faces");
    assert.ok(railFaces > 0, "emits viaduct rail faces");
    assert.ok(maxBallastY < VIADUCT_TRACK_Y - 0.17 / CITY_UNIT - 0.005,
      "station ballast top (" + maxBallastY.toFixed(3) + ") sits strictly below sleepers (3.229)");
    assert.ok(Math.abs(maxRailY - VIADUCT_TRACK_Y) < 0.005 && Math.abs(minRailY - VIADUCT_TRACK_Y) < 0.005,
      "station rail heads sit at VIADUCT_TRACK_Y=" + VIADUCT_TRACK_Y.toFixed(2) + " (got " + minRailY.toFixed(3) + ".." + maxRailY.toFixed(3) + ")");

    // Confirm no scenery train rides above VIADUCT_TRACK_Y (e.g. y 5.08 over the Chuo bay).
    for (const tr of passingTrains(map)) {
      for (let d = 0; d <= tr.path.length; d += 4) {
        const y = tr.path.atDistance(d).at[1]!;
        assert.ok(y <= VIADUCT_TRACK_Y + 0.05, tr.id + " never spikes above VIADUCT_TRACK_Y (got " + y.toFixed(2) + ")");
      }
    }
  });

  it("keeps yellow tenji stripes strictly inside tapered and curved platform polygons without overhanging trackbeds", () => {
    const f = tokyoStationFrame(station);
    const platforms = map.cover.filter((cover) => {
      if (cover.kind !== "platform") return false;
      const ring = cover.rings[0] ?? [];
      if (ring.length < 3 || ringArea(ring) < 120) return false;
      const [pcx, pcz] = ringCentre(ring);
      const [ps, pt] = f.fromWorld(pcx, pcz);
      if (ps < TS_VIADUCT_S0 - 6 || ps > TS_VIADUCT_S1 + 6 || pt < TS_VIADUCT_T0 - 2 || pt > TS_VIADUCT_T1 + 2) return false;
      const pob = orientedBox(ring);
      return Math.abs(pob.u[0] * f.u[0] + pob.u[1] * f.u[1]) >= 0.92;
    });
    assert.equal(platforms.length, 10, "10 elevated Tokyo Station platforms");

    const s = citySolids();
    drawTokyoStation(s, map, station);
    // Match any tenji-coloured face (whether box-shaded or face-shaded).
    const probe = citySolids();
    probe.face([[0, 0, 0], [1, 0, 0], [1, 0, 1]], TOKYO_STATION_LOOK.tenji, 1);
    const [tr, tg, tb] = probe.faces[0]!.paint.rgb;
    const isTenji = (rgb: readonly [number, number, number]): boolean => {
      const k = rgb[0] / (tr || 1);
      return k > 0.5 && Math.abs(rgb[1] - tg * k) < 0.02 && Math.abs(rgb[2] - tb * k) < 0.02;
    };
    const tenjiFaces = s.faces.filter((face) => isTenji(face.paint.rgb));
    assert.ok(tenjiFaces.length >= 20, "emits tenji stripes along platform edges (" + tenjiFaces.length + ")");

    const coveredPlatforms = new Set<number>();
    let outsideCorners = 0;
    for (const face of tenjiFaces) {
      for (const p of face.points) {
        const pt: [number, number] = [p[0] ?? 0, p[2] ?? 0];
        const hit = platforms.findIndex((pl) => inFootprint(pt, [pl.rings[0]!]));
        if (hit < 0) outsideCorners++;
        else coveredPlatforms.add(hit);
      }
    }
    assert.equal(outsideCorners, 0, "no yellow tenji stripe corner overhangs the trackbed (" + outsideCorners + " outside)");
    assert.equal(coveredPlatforms.size, platforms.length, "all 10 platforms carry yellow tenji stripes");
  });

  it("places 3F North Platform Concourse beside 1-4 Chuo/Yamanote and South beside the Shinkansen transfer", () => {
    const own = TOKYO_STATION.plan(map, station, []);
    const { frame, floors } = planFootprint({
      rings: station.rings, door: station.rings[0]?.[0] ?? station.centre, base: 0.34, eave: own.eave, kind: "office",
      scale: RESIDENT_SCALE, floors: own.floors, spare: own.spare, storeys: own.storeys, rows: 2,
      ...(own.fill !== undefined && { fill: own.fill }), ...(own.levels && { levels: own.levels }),
      ...(own.ceilings && { ceilings: own.ceilings }), ...(own.lifts && { lifts: own.lifts }),
      axis: own.axis, hall: own.hall, fixtures: own.fixtures,
    });
    const labels = frame.fixtures?.[2]?.labels ?? [];
    const chuoLabel = labels.find((l) => l.name.includes("1-4 Chuo"))!;
    const shinkansenLabel = labels.find((l) => l.name.includes("Shinkansen"))!;
    assert.ok(chuoLabel && shinkansenLabel, "3F has Chuo/Yamanote and Shinkansen fixture labels");

    const { pieces } = floorCut(frame, floors[2]!);
    const northRoom = pieces.find((p) => p.room.name === "North Platform Concourse");
    const southRoom = pieces.find((p) => p.room.name === "South Platform Concourse");
    assert.ok(northRoom && southRoom, "3F has North and South Platform Concourse rooms");

    const northCx = (northRoom.rect[0] + northRoom.rect[1]) / 2;
    const southCx = (southRoom.rect[0] + southRoom.rect[1]) / 2;
    const chuoX = chuoLabel.at[0]!;
    const shinkansenX = shinkansenLabel.at[0]!;
    assert.ok(Math.abs(northCx - chuoX) < Math.abs(northCx - shinkansenX),
      `North Platform Concourse (x=${northCx.toFixed(1)}) sits beside 1-4 Chuo/Yamanote (x=${chuoX.toFixed(1)})`);
    assert.ok(Math.abs(southCx - shinkansenX) < Math.abs(southCx - chuoX),
      `South Platform Concourse (x=${southCx.toFixed(1)}) sits beside Shinkansen transfer (x=${shinkansenX.toFixed(1)})`);
  });
});
