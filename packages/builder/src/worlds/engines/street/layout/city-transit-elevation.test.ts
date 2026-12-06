import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseProjectWorld, validateSociety } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, parisSociety, tokyoSociety } from "../../../../simulation/catalog/index.ts";
import { liveSessionFiles } from "../../../../simulation/live/index.ts";
import { findHauptbahnhof, HBF_STADTBAHN_Y } from "./berlin-landmark-hauptbahnhof-frame.ts";
import { cityMap } from "./city-map-data.ts";
import { GROUND_Y, METRO_VIADUCT_Y, RAIL_Y, ROAD_Y, TRACK_Y, VIADUCT_TRACK_Y } from "./city-map-levels.ts";
import { pointInRing } from "./city-map-plane.ts";
import { grandStation } from "./city-map-station.ts";
import { passingTrains } from "./city-map-trains.ts";
import { cityRailElevation } from "./city-transit-elevation.ts";

interface ServiceDef {
  mode: string;
  stops: { id: string; path: number[][] }[];
}

test("Berlin Stadtbahn S3/S5/S7/S9 run smoothly on the +7.2 m viaduct and match Hauptbahnhof +10 m deck with passingTrains", () => {
  const files = compileProject(validateSociety(berlinSociety()), liveSessionFiles);
  const world = parseProjectWorld(files, "preview/Simfile").world as { services?: Record<string, ServiceDef> };
  const map = cityMap("berlin");
  const elev = cityRailElevation(map);
  const hbf = findHauptbahnhof(map)!;
  const hbfDeckY = GROUND_Y + HBF_STADTBAHN_Y;
  const solidViaduct = map.buildings.filter((b) => !b.hidden && !b.outline && !grandStation(b) && (b.base ?? 0) <= 1.5);

  for (const serviceId of ["line-s3", "line-s5", "line-s7", "line-s9"]) {
    const svc = world.services?.[serviceId];
    assert.ok(svc, `missing ${serviceId}`);
    let minY = Infinity, maxY = 0;
    let clips = 0;
    let hbfStopY = 0;
    for (const stop of svc.stops) {
      if (stop.id === "hauptbahnhof") hbfStopY = stop.path[0]?.[2] ?? 0;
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
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          for (const bld of solidViaduct) {
            const [l, r, n, f] = bld.box;
            if (x < l || x > r || z < n || z > f) continue;
            const drawnTop = GROUND_Y + Math.min(bld.top, elev.buildingCap(bld.index) ?? bld.top);
            if (drawnTop > TRACK_Y && pointInRing([x, z], bld.rings[0] ?? []) && y < drawnTop) {
              clips++;
            }
          }
        }
      }
    }
    assert.ok(minY >= VIADUCT_TRACK_Y - 0.05, `${serviceId} stays on elevated viaduct (minY=${minY.toFixed(2)})`);
    assert.ok(maxY <= hbfDeckY + 0.05, `${serviceId} never spikes above Hauptbahnhof +10 m deck (maxY=${maxY.toFixed(2)})`);
    assert.ok(Math.abs(hbfStopY - hbfDeckY) < 0.1, `${serviceId} stops on Hauptbahnhof +10 m deck (${hbfStopY.toFixed(2)} vs ${hbfDeckY.toFixed(2)})`);
    assert.equal(clips, 0, `${serviceId} has ${clips} samples clipping through drawn viaduct buildings`);
  }

  // Scenery passingTrains use the same unified elevation mechanism through Hauptbahnhof and the viaduct.
  const trains = passingTrains(map);
  assert.ok(trains.length >= 3);
  for (const tr of trains) {
    const stopPt = tr.path.atDistance(tr.stop).at;
    assert.ok(Math.hypot(stopPt[0] - hbf.centre[0], stopPt[2] - hbf.centre[1]) < 80);
    assert.ok(Math.abs(stopPt[1] - hbfDeckY) < 0.15, `${tr.id} matches Hauptbahnhof +10 m deck (${stopPt[1].toFixed(2)})`);
  }
});

test("Berlin ground trams at Invalidenstrasse and Amsterdam trams remain at RAIL_Y", () => {
  const berlin = parseProjectWorld(compileProject(validateSociety(berlinSociety()), liveSessionFiles), "preview/Simfile").world as {
    services?: Record<string, ServiceDef>;
  };
  for (const id of ["line-m5", "line-m8", "line-m10"]) {
    const tram = berlin.services?.[id];
    assert.ok(tram, `missing ${id}`);
    for (const stop of tram.stops) {
      for (const wp of stop.path) {
        assert.equal(wp[2], RAIL_Y, `${id} stays at RAIL_Y (${RAIL_Y})`);
      }
    }
  }

  const amsterdam = parseProjectWorld(compileProject(validateSociety(amsterdamSociety()), liveSessionFiles), "preview/Simfile").world as {
    services?: Record<string, ServiceDef>;
  };
  const tram2 = amsterdam.services?.["line-tram-2"];
  assert.ok(tram2);
  for (const stop of tram2.stops) {
    for (const wp of stop.path) {
      assert.equal(wp[2], RAIL_Y, `Amsterdam tram 2 stays at RAIL_Y (${RAIL_Y})`);
    }
  }
});

test("Tokyo Ochanomizu tunnel approaches stay at ground while viaduct bridges, Berlin Stadtbahn and Perleberger Bruecke rise", () => {
  const tokyo = cityMap("tokyo");
  const tokyoElev = cityRailElevation(tokyo);
  for (const ri of [429, 439, 441, 454, 461, 463, 464]) {
    const r = tokyo.rails[ri]!;
    assert.equal(tokyoElev.isElevatedRail(ri), false, `Tokyo Ochanomizu ri=${ri} must not be lifted`);
    for (const [x, z] of [r.points[0]!, r.points[r.points.length - 1]!]) {
      assert.equal(tokyoElev.railYAt(ri, x, z), TRACK_Y, `Tokyo Ochanomizu ri=${ri} stays at ground TRACK_Y`);
    }
  }
  // Akihabara and Yurakucho bridge viaducts stay elevated.
  assert.ok(tokyoElev.trackYAt(-205, 340) >= VIADUCT_TRACK_Y - 0.05, "Yurakucho bridge viaduct stays elevated");
  assert.ok(tokyoElev.trackYAt(149, -799) >= VIADUCT_TRACK_Y - 0.05, "Akihabara bridge viaduct stays elevated");

  // Berlin Stadtbahn short non-bridge gaps stay elevated, Perleberger Bruecke bridges rise, and Nord-Sued-Tunnel approaches stay at ground.
  const berlin = cityMap("berlin");
  const berlinElev = cityRailElevation(berlin);
  for (const ri of [610, 624, 640, 641]) {
    const p = berlin.rails[ri]!.points[0]!;
    assert.equal(berlinElev.isElevatedRail(ri), true, `Berlin Stadtbahn gap ri=${ri} stays lifted`);
    assert.ok(berlinElev.railYAt(ri, p[0], p[1]) >= VIADUCT_TRACK_Y - 0.05, `Berlin Stadtbahn gap ri=${ri} stays at viaduct height`);
  }
  for (const ri of [729, 731, 770, 794, 795, 796]) {
    const p = berlin.rails[ri]!.points[0]!;
    assert.equal(berlinElev.isElevatedRail(ri), true, `Berlin Perleberger Bruecke ri=${ri} is lifted`);
    assert.equal(berlinElev.railYAt(ri, p[0], p[1]), VIADUCT_TRACK_Y, `Berlin Perleberger Bruecke ri=${ri} sits at VIADUCT_TRACK_Y`);
  }
  for (const ri of [745, 779, 800, 801]) {
    const p = berlin.rails[ri]!.points[0]!;
    assert.equal(berlinElev.isElevatedRail(ri), false, `Berlin tunnel approach ri=${ri} stays at ground`);
    assert.equal(berlinElev.railYAt(ri, p[0], p[1]), TRACK_Y, `Berlin tunnel approach ri=${ri} stays at TRACK_Y`);
  }

  // Amsterdam remains unlifted.
  assert.equal(cityRailElevation(cityMap("amsterdam")).hasElevated, false, "Amsterdam stays ground-level");
});

test("Paris Metro 6 and Metro 5 ride unified metro viaducts with ramps while other Metro/RER lines stay underground", () => {
  const paris = parseProjectWorld(compileProject(validateSociety(parisSociety()), liveSessionFiles), "preview/Simfile").world as {
    services?: Record<string, ServiceDef>;
  };
  const m6 = paris.services?.["line-m6"];
  assert.ok(m6, "missing line-m6");
  const m6Ys = m6.stops.flatMap((stop) => stop.path.map((wp) => wp[2] ?? 0));
  assert.ok(m6Ys.some((y) => y < -1), "Metro 6 has underground tunnel segments");
  assert.ok(m6Ys.some((y) => y > TRACK_Y + 0.2 && y < METRO_VIADUCT_Y - 0.2), "Metro 6 ramps smoothly from Passy portal onto Bir-Hakeim viaduct");
  assert.ok(m6Ys.some((y) => Math.abs(y - METRO_VIADUCT_Y) < 0.05), `Metro 6 rides Bir-Hakeim viaduct (${METRO_VIADUCT_Y})`);
  const birHakeim = m6.stops.find((stop) => stop.id === "bir-hakeim");
  assert.ok(birHakeim, "Metro 6 includes Bir-Hakeim stop");
  assert.ok(Math.abs((birHakeim.path[0]?.[2] ?? 0) - METRO_VIADUCT_Y) < 0.05, "Bir-Hakeim sits on metro viaduct deck");

  const m5 = paris.services?.["line-m5"];
  assert.ok(m5, "missing line-m5");
  const m5Ys = m5.stops.flatMap((stop) => stop.path.map((wp) => wp[2] ?? 0));
  assert.ok(m5Ys.some((y) => y < -1), "Metro 5 has underground tunnel segments");
  assert.ok(m5Ys.some((y) => y > TRACK_Y + 0.2 && y < METRO_VIADUCT_Y - 0.2), "Metro 5 ramps onto Viaduc d'Austerlitz");
  assert.ok(m5Ys.some((y) => Math.abs(y - METRO_VIADUCT_Y) < 0.05), `Metro 5 rides Austerlitz viaduct (${METRO_VIADUCT_Y})`);

  for (const id of ["line-m1", "line-m4", "line-m7", "line-rer-a", "line-rer-b", "line-rer-c"]) {
    const svc = paris.services?.[id];
    assert.ok(svc, `missing ${id}`);
    for (const stop of svc.stops) {
      for (const wp of stop.path) {
        assert.ok((wp[2] ?? 0) < -1, `${id} stays underground`);
      }
    }
  }

  const bus69 = paris.services?.["line-bus-69"];
  assert.ok(bus69, "missing line-bus-69");
  for (const stop of bus69.stops) {
    for (const wp of stop.path) {
      assert.equal(wp[2], ROAD_Y, `RATP Bus 69 stays at ROAD_Y (${ROAD_Y})`);
    }
  }
});

test("Tokyo elevated JR lines ride the +7.2 m viaduct, ramp at Ochanomizu and keep underground lines hidden", () => {
  const files = compileProject(validateSociety(tokyoSociety()), liveSessionFiles);
  const world = parseProjectWorld(files, "preview/Simfile").world as { services?: Record<string, ServiceDef> };
  const map = cityMap("tokyo");
  const elev = cityRailElevation(map);
  const solidViaduct = map.buildings.filter((b) => !b.hidden && !b.outline && !grandStation(b) && (b.base ?? 0) <= 1.5);

  for (const serviceId of ["line-jr-jy", "line-jr-jk", "line-jr-jc", "line-jr-jb"]) {
    const svc = world.services?.[serviceId];
    assert.ok(svc, `missing ${serviceId}`);
    let minY = Infinity, maxY = 0;
    let clips = 0;
    for (const stop of svc.stops) {
      for (let i = 0; i + 1 < stop.path.length; i++) {
        const a = stop.path[i]!, b = stop.path[i + 1]!;
        const dist = Math.hypot((b[1] ?? 0) - (a[1] ?? 0), (b[3] ?? 0) - (a[3] ?? 0));
        const steps = Math.max(1, Math.ceil(dist / 2));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const x = (a[1] ?? 0) * (1 - t) + (b[1] ?? 0) * t;
          const y = (a[2] ?? 0) * (1 - t) + (b[2] ?? 0) * t;
          const z = (a[3] ?? 0) * (1 - t) + (b[3] ?? 0) * t;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          for (const bld of solidViaduct) {
            if (y <= TRACK_Y + 0.5 && bld.use === "station") continue;
            const [l, r, n, f] = bld.box;
            if (x < l || x > r || z < n || z > f) continue;
            const drawnTop = GROUND_Y + Math.min(bld.top, elev.buildingCap(bld.index) ?? bld.top);
            if (drawnTop > TRACK_Y && pointInRing([x, z], bld.rings[0] ?? []) && y < drawnTop) {
              clips++;
            }
          }
        }
      }
    }
    assert.ok(Math.abs(maxY - VIADUCT_TRACK_Y) < 0.05, `${serviceId} rides at VIADUCT_TRACK_Y (maxY=${maxY.toFixed(2)})`);
    assert.ok(minY >= TRACK_Y - 0.05, `${serviceId} never dips below TRACK_Y (minY=${minY.toFixed(2)})`);
    assert.equal(clips, 0, `${serviceId} has ${clips} samples clipping through drawn viaduct buildings`);
  }

  for (const serviceId of ["line-jr-jc", "line-jr-jb"]) {
    const svc = world.services?.[serviceId];
    assert.ok(svc, `missing ${serviceId}`);
    const ochanomizu = svc.stops.find((s) => s.id === "ochanomizu");
    assert.ok(ochanomizu, `${serviceId} stops at ochanomizu`);
    assert.equal(ochanomizu.path[0]?.[2], TRACK_Y, `${serviceId} reaches Ochanomizu at ground TRACK_Y`);
  }

  for (const serviceId of ["line-jr-jo", "line-metro-g", "line-metro-m", "line-metro-h", "line-metro-t", "line-metro-c", "line-metro-y", "line-metro-z", "line-toei-a", "line-toei-i", "line-toei-s"]) {
    const svc = world.services?.[serviceId];
    assert.ok(svc, `missing ${serviceId}`);
    for (const stop of svc.stops) {
      for (const wp of stop.path) {
        assert.ok((wp[2] ?? 0) < 0, `${serviceId} stays underground (y=${wp[2]})`);
      }
    }
  }
});
