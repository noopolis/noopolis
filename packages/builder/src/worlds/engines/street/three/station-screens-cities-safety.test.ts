import assert from "node:assert/strict";
import { beforeAll, describe, it } from "vitest";
import { citySolids, inFootprint, pointInRing } from "../../../shared/layout/index.ts";
import { cityMesh, drawSignLine } from "../../../shared/three/index.ts";
import {
  amsterdamSociety, buenosAiresAlmagroSociety, florenceSociety,
  newYorkSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { computePlatformDepartures, resolveTransitCircuits } from "../layout/station-departures.ts";
import { furnishTransit, type TransitCity } from "../layout/street-transit-world.ts";
import { loadCityStationScreens, cityStationScreenInstances, cityStationScreenPlacements } from "./station-screens-cities.ts";
import {
  computeSmnSceneryDeparture, florenceStationPlacements, sceneryTrainDistanceMetres,
} from "./station-screens-florence.ts";
import { liveRoofHeightAbove, platformEdgeGapMetres } from "./station-screens-kit.ts";
import { parisPlatformMountsForTest } from "./station-screens-paris.ts";

beforeAll(async () => {
  await Promise.all(["amsterdam", "paris", "tokyo", "florence", "new-york", "buenos-aires-almagro", "berlin"].map(loadCityStationScreens));
});

function insideAnySolidBuilding(cityId: string, pt: readonly [number, number]): boolean {
  const map = cityMap(cityId);
  return map.buildings.some((b) =>
    !b.hidden && !b.shed
    && pt[0] >= b.box[0] && pt[0] <= b.box[1] && pt[1] >= b.box[2] && pt[1] <= b.box[3]
    && inFootprint([pt[0], pt[1]], b.rings),
  );
}

describe("City station screen safety, anchoring, track truth and sign fit", () => {
  it("reaches 0 min at arrival on every city terminus and Firenze SMN scenery track with zero synthetic fallback", () => {
    const parisCircuits = resolveTransitCircuits(parisSociety(), 15);
    const parisMounts = parisPlatformMountsForTest(cityMap("paris"));
    assert.ok(parisMounts.length >= 8, "Paris should mount SIEL boards on viaduct platforms");
    for (const mount of parisMounts) {
      const svc = mount.spec.services?.[0] ?? "";
      const circuit = parisCircuits?.[svc];
      assert.ok(circuit, `Paris mount ${mount.id} missing circuit ${svc}`);
      const stopId = mount.spec.stopIds[0];
      if (!stopId) { // The side of a terminus that no train calls at: the other side keeps the stop.
        const station = mount.spec.stationId.replace("paris-", ""), sameStation = parisMounts.filter((m) => m.spec.stationId === mount.spec.stationId);
        assert.ok(!circuit.stops.some((s) => s.id === `${station}-r`), `Paris mount ${mount.id} lost its trains`);
        assert.ok(sameStation.some((m) => m.spec.stopIds[0] === station), `Paris ${station} needs a side with trains`);
        continue;
      }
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
