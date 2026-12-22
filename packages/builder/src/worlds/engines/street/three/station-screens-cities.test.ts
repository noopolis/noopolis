import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { citySolids, inFootprint, pointInRing } from "../../../shared/layout/index.ts";
import { cityMesh, drawSignLine } from "../../../shared/three/index.ts";
import {
  amsterdamSociety, buenosAiresAlmagroSociety, florenceSociety,
  newYorkSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/cities/index.ts";
import { furnishTransit, type TransitCity } from "../layout/street-transit-world.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import {
  computePlatformDepartures, resolveTransitCircuits, type LiveTransitVehicle, type StationDeparture,
} from "../layout/station-departures.ts";
import {
  AMSTERDAM_CTA_METRICS, amsterdamScreenCacheStats, buildAmsterdamNsCtaMesh,
} from "./station-screens-amsterdam.ts";
import {
  BUENOS_AIRES_SUBTE_METRICS, buildBuenosAiresBocaTotemMesh, buildBuenosAiresSubteLedMesh,
} from "./station-screens-buenos-aires.ts";
import {
  cityStationScreenInstances, cityStationScreenPlacements, simulationSecondsOfDay,
} from "./station-screens-cities.ts";
import {
  FLORENCE_SOLARI_METRICS, buildFlorenceSolariMesh, computeSmnSceneryDeparture,
  florenceStationPlacements, sceneryTrainDistanceMetres,
} from "./station-screens-florence.ts";
import {
  liveRoofHeightAbove, nearestRailGapMetres, platformEdgeGapMetres, simClockParts,
} from "./station-screens-kit.ts";
import {
  NEW_YORK_PACIS_METRICS, buildNewYorkEntranceLintelMesh, buildNewYorkPacisMesh,
} from "./station-screens-new-york.ts";
import {
  PARIS_SIEL_METRICS, buildParisSielMesh, parisPlatformMountsForTest,
} from "./station-screens-paris.ts";
import {
  TOKYO_ATOS_METRICS, buildTokyoAtosMesh, buildTokyoClockMesh,
} from "./station-screens-tokyo.ts";

function sampleDeparture(overrides: Partial<StationDeparture> = {}): StationDeparture {
  return {
    vehicleId: "v/1",
    serviceId: "line-ic-direct",
    stopId: "centraal-station",
    line: "IC direct",
    destination: "Rotterdam Centraal",
    viaLines: ["via Schiphol Airport", ""],
    remainingTicks: 12,
    remainingSeconds: 180,
    minutes: 3,
    atPlatform: false,
    status: "on_time",
    delayMinutes: 0,
    ...overrides,
  };
}

function insideAnyPlatform(cityId: string, pt: readonly [number, number]): boolean {
  const map = cityMap(cityId);
  return map.cover.some((c) => c.kind === "platform" && c.rings[0] && pointInRing([pt[0], pt[1]], c.rings[0]));
}

function insideAnySolidBuilding(cityId: string, pt: readonly [number, number]): boolean {
  const map = cityMap(cityId);
  return map.buildings.some((b) =>
    !b.hidden && !b.shed
    && pt[0] >= b.box[0] && pt[0] <= b.box[1] && pt[1] >= b.box[2] && pt[1] <= b.box[3]
    && inFootprint([pt[0], pt[1]], b.rings),
  );
}

describe("City-authentic station screens, clocks and signs", () => {
  it("matches measured photo aspect ratios and text-height shares within 5 percent for all six cities", () => {
    const specs = [
      { city: "amsterdam", w: AMSTERDAM_CTA_METRICS.totalWidthM, h: AMSTERDAM_CTA_METRICS.totalHeightM, photoRatio: 2.15 / 0.68, textShare: AMSTERDAM_CTA_METRICS.destinationTextHeightM / AMSTERDAM_CTA_METRICS.screenFaceHeightM, photoTextShare: 0.20 },
      { city: "paris", w: PARIS_SIEL_METRICS.widthM, h: PARIS_SIEL_METRICS.heightM, photoRatio: 1.18 / 0.48, textShare: PARIS_SIEL_METRICS.digitHeightM / PARIS_SIEL_METRICS.screenFaceHeightM, photoTextShare: 0.44 },
      { city: "tokyo", w: TOKYO_ATOS_METRICS.widthM, h: TOKYO_ATOS_METRICS.heightM, photoRatio: 1.50 / 0.48, textShare: TOKYO_ATOS_METRICS.rowTextHeightM / TOKYO_ATOS_METRICS.ledFaceHeightM, photoTextShare: 0.22 },
      { city: "new-york", w: NEW_YORK_PACIS_METRICS.widthM, h: NEW_YORK_PACIS_METRICS.heightM, photoRatio: 1.22 / 0.36, textShare: NEW_YORK_PACIS_METRICS.minuteDigitHeightM / NEW_YORK_PACIS_METRICS.lcdFaceHeightM, photoTextShare: 0.24 },
      { city: "buenos-aires", w: BUENOS_AIRES_SUBTE_METRICS.widthM, h: BUENOS_AIRES_SUBTE_METRICS.heightM, photoRatio: 1.15 / 0.30, textShare: BUENOS_AIRES_SUBTE_METRICS.rowTextHeightM / BUENOS_AIRES_SUBTE_METRICS.ledFaceHeightM, photoTextShare: 0.27 },
      { city: "florence", w: FLORENCE_SOLARI_METRICS.widthM, h: FLORENCE_SOLARI_METRICS.heightM, photoRatio: 1.75 / 0.72, textShare: FLORENCE_SOLARI_METRICS.rowTextHeightM / FLORENCE_SOLARI_METRICS.ledFaceHeightM, photoTextShare: 0.20 },
    ] as const;

    for (const s of specs) {
      const ratioErr = Math.abs((s.w / s.h) - s.photoRatio) / s.photoRatio;
      const textErr = Math.abs(s.textShare - s.photoTextShare) / s.photoTextShare;
      assert.ok(ratioErr <= 0.05, `${s.city} aspect ratio drift ${(ratioErr * 100).toFixed(2)}% exceeds 5%`);
      assert.ok(textErr <= 0.05, `${s.city} text-height share drift ${(textErr * 100).toFixed(2)}% exceeds 5%`);
    }
  });

  it("places zero posts in tracks, keeps every surface screen on a mapped platform, and leaves ancient Rome empty", () => {
    const surfaceCities = ["amsterdam", "paris", "tokyo", "florence"] as const;
    for (const cityId of surfaceCities) {
      const map = cityMap(cityId);
      const placements = cityStationScreenPlacements(cityId, map);
      const ids = new Set(placements.map((p) => p.id));
      assert.equal(ids.size, placements.length, `${cityId} placement IDs must be unique`);
      if (cityId === "florence") {
        assert.ok(placements.filter((p) => p.surface === "tram-stop").length >= 2, "Florence must mount >= 2 Tramvia boards");
      }
      const screens = placements.filter((p) => p.kind === "screen");
      assert.ok(screens.length >= 2, `${cityId} must mount at least 2 live screens, got ${screens.length}`);
      for (const p of placements) {
        for (const post of p.postPoints) {
          const includeTram = p.surface === "tram-stop";
          const gap = nearestRailGapMetres(map, post, includeTram);
          assert.ok(gap >= 2.2, `${cityId} ${p.id} post too close to track (${gap.toFixed(2)} m < 2.2 m)`);
          if (p.surface === "platform") {
            assert.ok(insideAnyPlatform(cityId, post), `${cityId} ${p.id} post must stand inside a mapped platform polygon`);
          }
        }
      }
    }

    // Underground-only cities place entrance portals strictly outside solid buildings and clear of rails.
    for (const cityId of ["new-york", "buenos-aires-almagro"] as const) {
      const map = cityMap(cityId);
      const placements = cityStationScreenPlacements(cityId, map);
      const ids = new Set(placements.map((p) => p.id));
      assert.equal(ids.size, placements.length, `${cityId} placement IDs must be unique`);
      const screens = placements.filter((p) => p.kind === "screen");
      assert.ok(screens.length >= 2, `${cityId} must mount at least 2 portal screens, got ${screens.length}`);
      for (const p of placements) {
        for (const post of p.postPoints) {
          assert.ok(!insideAnySolidBuilding(cityId, post), `${cityId} ${p.id} post collides with a building/shopfront`);
          assert.ok(nearestRailGapMetres(map, post) >= 2.2, `${cityId} ${p.id} post too close to rail`);
        }
      }
    }

    // Ancient Rome (AD 320) must never receive modern station screens, and Berlin stays in its own module.
    assert.deepEqual(cityStationScreenPlacements("rome", cityMap("rome")), []);
    assert.deepEqual(cityStationScreenPlacements("berlin", cityMap("berlin")), []);
  });

  it("drives live minutes from real simulated trains (countdown, 0 min arrival, delayed, cancelled, next train)", () => {
    const cityChecks = [
      { id: "amsterdam", society: amsterdamSociety(), service: "line-ic-direct", stop: "centraal-station" },
      { id: "paris", society: parisSociety(), service: "line-m6", stop: "bir-hakeim" },
      { id: "tokyo", society: tokyoSociety(), service: "line-jr-jy", stop: "tokyo" },
      { id: "new-york", society: newYorkSociety(), service: "line-mta-1", stop: "times-square-42nd-street" },
      { id: "buenos-aires-almagro", society: buenosAiresAlmagroSociety(), service: "line-subte-a", stop: "castro-barros" },
      { id: "florence", society: florenceSociety(), service: "line-t1", stop: "valfonda-stazione-santa-maria-novella" },
    ] as const;

    for (const c of cityChecks) {
      const circuits = resolveTransitCircuits(c.society, 15);
      assert.ok(circuits?.[c.service], `${c.id} missing circuit ${c.service}`);
      const stops = circuits[c.service]!.stops;
      const targetIdx = stops.findIndex((s) => s.id === c.stop);
      assert.ok(targetIdx >= 0, `${c.id} missing stop ${c.stop}`);
      const prevStop = stops[(targetIdx - 1 + stops.length) % stops.length]!;
      const travelTicks = prevStop.travel_ticks;

      const approaching: LiveTransitVehicle[] = [
        { id: `${c.service}/1`, service: c.service, nextStop: c.stop, progress: 0.5, waiting: false },
      ];
      const spec = { stationId: c.id, platformLabel: c.id, stopIds: [c.stop], services: [c.service] };
      const depsApproach = computePlatformDepartures(spec, circuits, approaching, 100, 15, 2);
      assert.equal(depsApproach.length, 1);
      const expectedMin = Math.max(1, Math.ceil((0.5 * travelTicks * 15) / 60));
      assert.equal(depsApproach[0]!.minutes, expectedMin, `${c.id} countdown must match real train leg`);

      const arrived: LiveTransitVehicle[] = [
        { id: `${c.service}/1`, service: c.service, stop: c.stop, waiting: true, dwellSince: 110, dwellUntil: 114 },
      ];
      const depsArrived = computePlatformDepartures(spec, circuits, arrived, 111, 15, 2);
      assert.equal(depsArrived[0]!.atPlatform, true);
      assert.equal(depsArrived[0]!.minutes, 0);

      const delayedAndCancelled: LiveTransitVehicle[] = [
        { id: `${c.service}/1`, service: c.service, nextStop: c.stop, progress: 0.5, delayed: true, delaySeconds: 180 },
        { id: `${c.service}/2`, service: c.service, nextStop: c.stop, progress: 0.2, cancelled: true },
      ];
      const depsDisrupt = computePlatformDepartures(spec, circuits, delayedAndCancelled, 100, 15, 2);
      assert.equal(depsDisrupt.find((d) => d.vehicleId.endsWith("/1"))?.status, "delayed");
      assert.equal(depsDisrupt.find((d) => d.vehicleId.endsWith("/2"))?.status, "cancelled");

      // Full scene instance generation succeeds cleanly for every city, and lit screens emit daytime light.
      const instances = cityStationScreenInstances({
        cityId: c.id,
        map: cityMap(c.id),
        services: circuits,
        vehicles: approaching,
        scenery: [],
        renderTick: 100,
        tickSeconds: 15,
        simSecondsOfDay: 10 * 3600 + 35 * 60 + 27,
      });
      assert.ok(instances.length >= 2, `${c.id} should render live station instances`);
      const litScreens = instances.filter((inst) => inst.id.startsWith("station-screen/"));
      assert.ok(litScreens.length >= 1 && litScreens.every((inst) => inst.roomLight === 4), `${c.id} lit screens must carry roomLight=4 for daytime brightness`);
    }
  });

  it("tracks simulation clock time to the exact second and caches meshes until text or clock changes", () => {
    const sec1 = simulationSecondsOfDay(10 * 60 + 35, 100.4, 100, 15); // 10:35:06
    const sec2 = simulationSecondsOfDay(10 * 60 + 35, 100.45, 100, 15); // still 10:35:06
    const sec3 = simulationSecondsOfDay(10 * 60 + 35, 100.5, 100, 15); // 10:35:07
    assert.equal(simClockParts(sec1).hhmmss, "10:35:06");
    assert.equal(simClockParts(sec2).hhmmss, "10:35:06");
    assert.equal(simClockParts(sec3).hhmmss, "10:35:07");

    const dep = sampleDeparture();
    const m1 = buildAmsterdamNsCtaMesh("4b", [dep], sec1);
    const buildsAfterFirst = amsterdamScreenCacheStats().builds;
    const m2 = buildAmsterdamNsCtaMesh("4b", [dep], sec2);
    assert.equal(m1, m2, "same second and readout must reuse cached CTA mesh without rebuilding");
    assert.equal(amsterdamScreenCacheStats().builds, buildsAfterFirst);
    const m3 = buildAmsterdamNsCtaMesh("4b", [dep], sec3);
    assert.notEqual(m1, m3, "advancing simulation clock by 1 second must move the second hand");

    // Verify every city builder updates on 0-min arrival, delay, cancel and simulation seconds.
    assert.notEqual(
      buildParisSielMesh("line-m6", "Nation", [dep], sec1),
      buildParisSielMesh("line-m6", "Nation", [sampleDeparture({ atPlatform: true, minutes: 0, remainingSeconds: 0 })], sec1),
    );
    assert.notEqual(
      buildNewYorkPacisMesh([dep], sec1),
      buildNewYorkPacisMesh([sampleDeparture({ line: "Q", atPlatform: true, minutes: 0, remainingSeconds: 0 })], sec1),
    );
    assert.notEqual(
      buildBuenosAiresSubteLedMesh([dep], sec1),
      buildBuenosAiresSubteLedMesh([sampleDeparture({ line: "A", status: "cancelled" })], sec1),
    );
    assert.notEqual(
      buildTokyoClockMesh(sec1),
      buildTokyoClockMesh(sec3),
    );
    assert.ok(buildTokyoAtosMesh({
      trackNum: "5", code: "JY", lineName: "Yamanote Line", color: "#6cb82e",
      serviceId: "line-jr-jy", stopIds: ["tokyo"], dirLabel: "for Shinagawa",
      destFwd: "Shinagawa", destRev: "Ueno", leftStation: "Yurakucho", rightStation: "Kanda",
    }, [dep], sec1).vertices.length > 200);
    const smnDep = computeSmnSceneryDeparture([], 0, 120, 5);
    assert.equal(smnDep, undefined, "SMN screens must never invent synthetic times when no scenery train runs");
    assert.notEqual(
      buildFlorenceSolariMesh("11", smnDep, sec1),
      buildFlorenceSolariMesh("11", smnDep, sec3),
    );
    assert.ok(buildNewYorkEntranceLintelMesh("Times Sq - 42 St", ["1", "N", "Q", "7"]).vertices.length > 200);
    assert.ok(buildBuenosAiresBocaTotemMesh("Castro Barros").vertices.length > 200);
  });

  it("reaches 0 min at arrival on every city terminus and Firenze SMN scenery track with zero synthetic fallback", () => {
    const parisCircuits = resolveTransitCircuits(parisSociety(), 15);
    const parisMounts = parisPlatformMountsForTest(cityMap("paris"));
    assert.ok(parisMounts.length >= 8, "Paris should mount SIEL boards on viaduct platforms");
    for (const mount of parisMounts) {
      const svc = mount.spec.services?.[0] ?? "";
      const circuit = parisCircuits?.[svc];
      assert.ok(circuit, `Paris mount ${mount.id} missing circuit ${svc}`);
      const stopId = mount.spec.stopIds[0]!;
      assert.ok(
        circuit.stops.some((s) => s.id === stopId),
        `Paris mount ${mount.id} stopId ${stopId} must exist in ${svc} circuit (no phantom -r at terminus)`,
      );
      const arrived = computePlatformDepartures(
        mount.spec, parisCircuits, [{ id: `${svc}/1`, service: svc, stop: stopId, progress: 0 }], 100, 15, 2,
      );
      assert.equal(arrived[0]?.minutes, 0, `Paris mount ${mount.id} must reach 0 min at arrival/layover`);
      assert.equal(arrived[0]?.atPlatform, true);
    }

    const terminusChecks = [
      { id: "amsterdam", soc: amsterdamSociety(), svc: "line-ic-direct", stop: "centraal-station" },
      { id: "paris-m5", soc: parisSociety(), svc: "line-m5", stop: "gare-d-austerlitz" },
      { id: "paris-m6", soc: parisSociety(), svc: "line-m6", stop: "dupleix" },
      { id: "tokyo-jc", soc: tokyoSociety(), svc: "line-jr-jc", stop: "tokyo" },
      { id: "nyc-7", soc: newYorkSociety(), svc: "line-mta-7", stop: "times-square-42nd-street" },
      { id: "ba-loria", soc: buenosAiresAlmagroSociety(), svc: "line-subte-a", stop: "loria" },
      { id: "ba-rio", soc: buenosAiresAlmagroSociety(), svc: "line-subte-a", stop: "rio-de-janeiro" },
      { id: "florence-t1", soc: florenceSociety(), svc: "line-t1", stop: "alamanni-stazione-santa-maria-novella" },
    ] as const;

    for (const t of terminusChecks) {
      const circuits = resolveTransitCircuits(t.soc, 15);
      const spec = { stationId: t.id, platformLabel: t.id, stopIds: [t.stop, `${t.stop}-r`], services: [t.svc] };
      const approach = computePlatformDepartures(
        spec, circuits, [{ id: `${t.svc}/1`, service: t.svc, nextStop: t.stop, progress: 0.4 }], 100, 15, 2,
      );
      assert.ok((approach[0]?.minutes ?? 0) >= 1, `${t.id} terminus must count down while approaching`);
      const layover = computePlatformDepartures(
        spec, circuits, [{ id: `${t.svc}/1`, service: t.svc, stop: t.stop, waiting: true, layoverUntil: 180 }], 120, 15, 2,
      );
      assert.equal(layover[0]?.minutes, 0, `${t.id} terminus must reach 0 min during terminus layover`);
      assert.equal(layover[0]?.atPlatform, true);
      // Downstream stop must count down smoothly while the train waits at the terminus (never stuck).
      const stops = circuits?.[t.svc]?.stops ?? [];
      const nextAfter = stops[(stops.findIndex((s) => s.id === t.stop) + 1) % stops.length];
      if (nextAfter && nextAfter.id !== t.stop) {
        const downSpec = { stationId: `${t.id}-next`, platformLabel: nextAfter.id, stopIds: [nextAfter.id], services: [t.svc] };
        const early = computePlatformDepartures(downSpec, circuits, [{ id: `${t.svc}/1`, service: t.svc, stop: t.stop, waiting: true, layoverUntil: 180 }], 120, 15, 1)[0];
        const late = computePlatformDepartures(downSpec, circuits, [{ id: `${t.svc}/1`, service: t.svc, stop: t.stop, waiting: true, layoverUntil: 180 }], 168, 15, 1)[0];
        assert.ok((early?.minutes ?? 0) > (late?.minutes ?? 0), `${t.id} downstream countdown must decrease during layoverUntil`);
      }
    }

    const scenery = passingTrains(cityMap("florence"));
    assert.ok(scenery.length >= 1, "Firenze SMN must have live passing scenery trains");
    const smnBoards = florenceStationPlacements(cityMap("florence")).filter((p) => p.id.startsWith("fl-smn-bin"));
    let matchedBoards = 0, emptyBoards = 0;
    for (const board of smnBoards) {
      const dep = computeSmnSceneryDeparture(scenery, 0, 120, 5, [board.at[0], board.at[2]]);
      const nearest = Math.min(...scenery.map((t) => sceneryTrainDistanceMetres(t, [board.at[0], board.at[2]])));
      if (nearest <= 11.0) {
        assert.ok(dep !== undefined, `${board.id} has flanking train at ${nearest.toFixed(1)} m and must display it`);
        const matchedTrain = scenery.find((t) => dep.vehicleId.startsWith(`${t.id}/`));
        assert.ok(matchedTrain && sceneryTrainDistanceMetres(matchedTrain, [board.at[0], board.at[2]]) <= 11.0, `${board.id} displayed a far train`);
        matchedBoards++;
      } else {
        assert.equal(dep, undefined, `${board.id} nearest train is ${nearest.toFixed(1)} m away and must stay empty`);
        emptyBoards++;
      }
    }
    assert.ok(matchedBoards >= 4 && emptyBoards >= 4, `expected both flanking (${matchedBoards}) and empty (${emptyBoards}) SMN boards`);

    // Florence Tramvia T1 dwelling at alamanni without layover timestamp must stay within 1.0 min of real arrival.
    const flCircuits = resolveTransitCircuits(florenceSociety(), 20);
    const tramDep = computePlatformDepartures(
      { stationId: "valfonda", platformLabel: "Valfonda SMN", stopIds: ["valfonda-stazione-santa-maria-novella-r"], services: ["line-t1"] },
      flCircuits,
      [{ id: "line-t1/1", service: "line-t1", stop: "alamanni-stazione-santa-maria-novella", waiting: true }],
      36, 20, 1,
    )[0];
    assert.ok(tramDep && Math.abs(tramDep.minutes - 1.67) <= 1.0, `Florence Tramvia ETA ${tramDep?.minutes} min must be within 1.0 min of 1.67 min`);

    let sawPos = false, sawZero = false;
    for (let tick = 0; tick < 400; tick++) {
      const dep = computeSmnSceneryDeparture(scenery, 0, tick, 5);
      if (!dep) continue;
      if (dep.minutes > 0) sawPos = true;
      if (dep.minutes === 0 && dep.atPlatform) sawZero = true;
    }
    assert.ok(sawPos && sawZero, "Firenze SMN Solari board must count down and reach 0 min when train arrives");
  });

  it("anchors every hanger in a live overhead roof or stands every open-platform board on ground posts >= 1 m from edge", () => {
    for (const cityId of ["amsterdam", "paris", "tokyo", "new-york", "buenos-aires-almagro", "florence"] as const) {
      const map = cityMap(cityId);
      const placements = cityStationScreenPlacements(cityId, map);
      const ids = new Set(placements.map((p) => p.id));
      assert.equal(ids.size, placements.length, `${cityId} placement IDs must be unique`);
      if (cityId === "florence") {
        assert.ok(placements.filter((p) => p.surface === "tram-stop").length >= 2, "Florence must mount >= 2 Tramvia boards");
      }
      const instances = cityStationScreenInstances({
        cityId, map, services: undefined, vehicles: [], scenery: [],
        renderTick: 100, tickSeconds: 15, simSecondsOfDay: 12 * 3600,
      });
      const byId = new Map(instances.map((inst) => [inst.id.replace(/^[^/]+\//, ""), inst]));
      assert.equal(
        instances.filter((inst) => inst.id.includes("paris-lamp-")).length, 0,
        "open Paris viaduct platforms must not emit floating pendant lamps",
      );
      for (const p of placements) {
        const inst = byId.get(p.id);
        assert.ok(inst, `${cityId} ${p.id} missing rendered instance`);
        let minY = Infinity, maxY = -Infinity;
        for (let i = 1; i < inst.mesh.vertices.length; i += 3) {
          const wy = (inst.at[1] ?? 0) + inst.mesh.vertices[i]! / CITY_UNIT;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
        }
        if (p.mountMode === "ceiling") {
          const roofH = liveRoofHeightAbove(map, [p.at[0], p.at[2]], p.deckY ?? 0);
          assert.ok(roofH !== undefined, `${cityId} ${p.id} hangs from ceiling without a live overhead roof`);
          assert.ok(maxY >= (p.deckY ?? 0) + roofH / CITY_UNIT - 0.05, `${cityId} ${p.id} hanger ends short of roof`);
        } else if (p.mountMode === "ground" || p.mountMode === "pole") {
          assert.ok(Math.abs(minY - (p.deckY ?? 0)) <= 0.15, `${cityId} ${p.id} ground post must touch deck`);
          if (cityId === "amsterdam") {
            assert.ok(!insideAnySolidBuilding(cityId, [p.at[0], p.at[2]]), `${cityId} ${p.id} ground board must not clip a brick station wall`);
          }
          if (p.mountMode === "ground" && p.surface === "platform") {
            const plat = map.cover.find((c) => c.kind === "platform" && c.rings[0] && pointInRing([p.at[0], p.at[2]], c.rings[0]));
            assert.ok(plat?.rings[0], `${cityId} ${p.id} missing platform ring`);
            for (const post of p.postPoints) {
              assert.ok(platformEdgeGapMetres(plat.rings[0], post) >= 0.99, `${cityId} ${p.id} post < 1.0 m from platform edge`);
            }
          }
        } else {
          assert.equal(p.mountMode, "portal", `${cityId} ${p.id} must declare mountMode`);
          if (p.kind === "sign") {
            assert.ok(Math.abs(minY - (p.deckY ?? 0)) <= 0.15, `${cityId} ${p.id} portal posts must touch ground`);
          } else {
            const lintel = byId.get(p.id.replace(/-(pacis|led)$/, (m) => (m === "-pacis" ? "-lintel" : "-totem")));
            assert.ok(lintel && maxY >= (lintel.at[1] ?? 0) - 0.35 / CITY_UNIT, `${cityId} ${p.id} portal hanger must reach lintel`);
          }
        }
      }
    }
  });

  it("fits every sign name inside its sign width across all six cities and removes colliding NYC/BA generic subway poles", () => {
    let checkedLabels = 0;
    for (const cityId of ["amsterdam", "paris", "tokyo", "new-york", "buenos-aires-almagro", "florence"] as const) {
      const placements = cityStationScreenPlacements(cityId, cityMap(cityId));
      for (const p of placements) {
        if (!p.signTexts?.length) continue;
        for (const label of p.signTexts) {
          checkedLabels++;
          assert.ok(!/Stati$/i.test(label.text), `${cityId} ${p.id} must not truncate station name: "${label.text}"`);
          assert.ok(label.maxWidthM <= p.widthMetres - 0.04, `${cityId} ${p.id} "${label.text}" box exceeds sign width`);
          const probe = cityMesh();
          drawSignLine(probe, label.text, { x: 0, y: 0, z: 0, height: label.heightM, width: label.maxWidthM, depth: 0, face: "#ffffff" });
          let minX = Infinity, maxX = -Infinity;
          for (const face of probe.faces) {
            for (const pt of face.points) {
              const px = pt[0] ?? 0;
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
            }
          }
          const renderedWidth = maxX - minX;
          assert.ok(
            renderedWidth > 0 && renderedWidth <= label.maxWidthM + 0.005,
            `${cityId} ${p.id} "${label.text}" width ${renderedWidth.toFixed(3)} m exceeds ${label.maxWidthM.toFixed(3)} m`,
          );
        }
      }
    }
    assert.ok(checkedLabels >= 30, `expected >= 30 sign labels checked across 6 cities, got ${checkedLabels}`);

    // Generic subway pole/box meshes must not be drawn on top of NYC or Buenos Aires station entrance portals.
    for (const [cityId, soc] of [["new-york", newYorkSociety()], ["buenos-aires-almagro", buenosAiresAlmagroSociety()]] as const) {
      const map = cityMap(cityId);
      const stub = furnishTransit(
        {
          bounds: map.bounds, mesh: citySolids(), mapCity: cityId, residentScale: 1,
          buildings: new Map(), streetPaths: undefined as unknown as TransitCity["streetPaths"],
        },
        soc,
      );
      const portals = cityStationScreenPlacements(cityId, map).filter((p) => p.kind === "sign");
      assert.ok(portals.length >= 3, `${cityId} must mount entrance portals`);
      for (const portal of portals) {
        for (const [ownerId, owner] of stub.mesh.owners) {
          if (!ownerId.startsWith("@station/subway/")) continue;
          const ox = ((owner.min[0] ?? 0) + (owner.max[0] ?? 0)) / 2;
          const oz = ((owner.min[2] ?? 0) + (owner.max[2] ?? 0)) / 2;
          const d = Math.hypot(ox - portal.at[0], oz - portal.at[2]);
          assert.ok(d > 3.0, `${cityId} generic subway owner ${ownerId} collides with portal ${portal.id} (d=${d.toFixed(2)})`);
        }
      }
    }
  });
});
