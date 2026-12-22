import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  amsterdamSociety, berlinSociety, buenosAiresAlmagroSociety,
  newYorkSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import {
  computePlatformDepartures, formatDepartureMinutes, resolveTransitCircuits,
  type LiveTransitVehicle, type PlatformDepartureSpec, type ServiceCircuit,
} from "../layout/station-departures.ts";
import {
  AMSTERDAM_NS_BOARD_THEME, BERLIN_SBAHN_BOARD_THEME, BUENOS_AIRES_SUBTE_BOARD_THEME,
  NEW_YORK_MTA_BOARD_THEME, PARIS_RATP_BOARD_THEME, ROME_RFI_BOARD_THEME, TOKYO_JR_BOARD_THEME,
  berlinFriedrichstrasseBoards, buildDepartureBoardMesh, cityDepartureBoards,
  cityDepartureTheme, stationDepartureBoardInstances,
  type DepartureBoardMount,
} from "./station-departure-board.ts";

const services: Readonly<Record<string, ServiceCircuit>> = {
  "line-s7": {
    mode: "train",
    stops: [
      { id: "jannowitzbrucke", dwell_ticks: 4, travel_ticks: 12 },
      { id: "friedrichstrasse", dwell_ticks: 4, travel_ticks: 18 },
      { id: "hauptbahnhof", dwell_ticks: 6, travel_ticks: 18 },
      { id: "friedrichstrasse-r", dwell_ticks: 4, travel_ticks: 12 },
    ],
  },
  "line-s5": {
    mode: "train",
    stops: [
      { id: "jannowitzbrucke", dwell_ticks: 4, travel_ticks: 12 },
      { id: "friedrichstrasse", dwell_ticks: 4, travel_ticks: 18 },
      { id: "hauptbahnhof", dwell_ticks: 6, travel_ticks: 18 },
      { id: "friedrichstrasse-r", dwell_ticks: 4, travel_ticks: 12 },
    ],
  },
};

const track6Spec: PlatformDepartureSpec = {
  stationId: "berlin-friedrichstrasse",
  platformLabel: "Gl. 6",
  stopIds: ["friedrichstrasse-r"],
  services: ["line-s7", "line-s5"],
  formatService: (id) => ({
    line: id === "line-s7" ? "S7" : "S5",
    destination: id === "line-s7" ? "Ahrensfelde" : "Strausberg Nord",
  }),
};

describe("Live station departure boards", () => {
  it("matches remaining minutes to the train's actual arrival tick and promotes the next train after departure", () => {
    // Tick length = 5 s. S7 is midway from Hauptbahnhof to Friedrichstrasse (progress = 0.5 on 18-tick leg -> 9 ticks = 45 s -> 1 min).
    // S5 is dwelling at Hauptbahnhof (dwellUntil 104 at renderTick 100 -> 4 + 18 = 22 ticks = 110 s -> 2 min).
    const approaching: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", nextStop: "friedrichstrasse-r", progress: 0.5, waiting: false },
      { id: "s5/1", service: "line-s5", stop: "hauptbahnhof", waiting: true, dwellSince: 98, dwellUntil: 104 },
    ];
    const at100 = computePlatformDepartures(track6Spec, services, approaching, 100, 5, 2);
    assert.equal(at100.length, 2);
    assert.equal(at100[0]!.line, "S7");
    assert.equal(at100[0]!.destination, "Ahrensfelde");
    assert.equal(at100[0]!.remainingTicks, 9);
    assert.equal(at100[0]!.minutes, 1);
    assert.equal(formatDepartureMinutes(at100[0]!.remainingSeconds, at100[0]!.atPlatform), "1 min");
    assert.equal(at100[1]!.line, "S5");
    assert.equal(at100[1]!.remainingTicks, 22);
    assert.equal(at100[1]!.minutes, 2);

    // 9 ticks later (renderTick 109): S7 arrives and dwells at Friedrichstrasse -> 0 min.
    // S5 is now 5 ticks into the 18-tick leg (progress = 5/18) -> 13 ticks left = 65 s -> 2 min.
    const arrived: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", stop: "friedrichstrasse-r", waiting: true, dwellSince: 109, dwellUntil: 113 },
      { id: "s5/1", service: "line-s5", nextStop: "friedrichstrasse-r", progress: 5 / 18, waiting: false },
    ];
    const at109 = computePlatformDepartures(track6Spec, services, arrived, 109, 5, 2);
    assert.equal(at109[0]!.vehicleId, "s7/1");
    assert.equal(at109[0]!.atPlatform, true);
    assert.equal(at109[0]!.minutes, 0);
    assert.equal(at109[1]!.vehicleId, "s5/1");
    assert.equal(Math.round(at109[1]!.remainingTicks), 13);

    // After S7 departs toward Jannowitzbrucke (renderTick 115): S5 is now first (7 ticks = 35 s -> 1 min).
    const departed: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", nextStop: "jannowitzbrucke", progress: 2 / 12, waiting: false },
      { id: "s5/1", service: "line-s5", nextStop: "friedrichstrasse-r", progress: 11 / 18, waiting: false },
    ];
    const at115 = computePlatformDepartures(track6Spec, services, departed, 115, 5, 2);
    assert.equal(at115[0]!.vehicleId, "s5/1");
    assert.equal(at115[0]!.line, "S5");
    assert.equal(at115[0]!.minutes, 1);
    assert.equal(at115[1]!.vehicleId, "s7/1");
    assert.ok(at115[1]!.remainingTicks > 40, "departed train wraps around the full circuit");
  });

  it("counts down remaining minutes while a train waits at its terminus using layoverUntil", () => {
    const terminusServices: Readonly<Record<string, ServiceCircuit>> = {
      "line-s7": {
        mode: "train",
        stops: [
          { id: "westkreuz", dwell_ticks: 60, travel_ticks: 18 },
          { id: "friedrichstrasse-r", dwell_ticks: 4, travel_ticks: 12 },
          { id: "ostbahnhof", dwell_ticks: 60, travel_ticks: 12 },
          { id: "friedrichstrasse", dwell_ticks: 4, travel_ticks: 18 },
        ],
      },
    };
    const waitingAtTerminus: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", stop: "westkreuz", waiting: true, layoverUntil: 260 },
    ];
    const at200 = computePlatformDepartures(track6Spec, terminusServices, waitingAtTerminus, 200, 5, 1)[0]!;
    const at224 = computePlatformDepartures(track6Spec, terminusServices, waitingAtTerminus, 224, 5, 1)[0]!;
    const at248 = computePlatformDepartures(track6Spec, terminusServices, waitingAtTerminus, 248, 5, 1)[0]!;
    const at260 = computePlatformDepartures(track6Spec, terminusServices, waitingAtTerminus, 260, 5, 1)[0]!;
    assert.equal(at200.remainingTicks, 78);
    assert.equal(at200.minutes, 7);
    assert.equal(at224.remainingTicks, 54);
    assert.equal(at224.minutes, 5);
    assert.equal(at248.remainingTicks, 30);
    assert.equal(at248.minutes, 3);
    assert.equal(at260.remainingTicks, 18);
    assert.equal(at260.minutes, 2);
    assert.equal(at224.status, "on_time");
  });

  it("shows the exact same departures and cached 3D screen on pause, seek and replay", () => {
    const vehicles: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", nextStop: "friedrichstrasse-r", progress: 0.25, waiting: false },
      { id: "s5/1", service: "line-s5", nextStop: "friedrichstrasse-r", progress: 0.75, waiting: false },
    ];
    const mounts = berlinFriedrichstrasseBoards();
    const first = stationDepartureBoardInstances(mounts, services, vehicles, 620, 5);
    // Seek forward to another tick, then replay back to tick 620 with the same snapshot.
    stationDepartureBoardInstances(mounts, services, [
      { id: "s7/1", service: "line-s7", stop: "friedrichstrasse-r", waiting: true, dwellSince: 634, dwellUntil: 638 },
    ], 635, 5);
    const replay = stationDepartureBoardInstances(mounts, services, vehicles, 620, 5);
    assert.equal(replay.length, first.length);
    for (let i = 0; i < first.length; i++) {
      assert.equal(replay[i]!.mesh, first[i]!.mesh, "replay reuses identical cached board mesh");
      assert.deepEqual(replay[i]!.at, first[i]!.at);
    }
  });

  it("is reusable for any station, platform and visual theme in another city", () => {
    const amsterdamMount: DepartureBoardMount = {
      id: "amsterdam-centraal-spoor-4",
      spec: {
        stationId: "amsterdam-centraal",
        platformLabel: "Spoor 4",
        stopIds: ["centraal"],
      },
      at: [10, 4, -20],
      heading: 0,
      widthMetres: 1.4,
      heightMetres: 0.5,
      depthMetres: 0.16,
      theme: { ...BERLIN_SBAHN_BOARD_THEME, face: "#0a2a5e" },
    };
    const nsServices: Readonly<Record<string, ServiceCircuit>> = {
      "line-ic": {
        mode: "train",
        stops: [
          { id: "sloterdijk", dwell_ticks: 2, travel_ticks: 24 },
          { id: "centraal", dwell_ticks: 4, travel_ticks: 24 },
        ],
      },
    };
    const deps = computePlatformDepartures(
      amsterdamMount.spec,
      nsServices,
      [{ id: "ic/1", service: "line-ic", nextStop: "centraal", progress: 0.5, waiting: false }],
      40,
      5,
      2,
    );
    assert.equal(deps.length, 1);
    assert.equal(deps[0]!.line, "IC");
    assert.equal(deps[0]!.minutes, 1);
    const mesh = buildDepartureBoardMesh(amsterdamMount, deps);
    assert.ok(mesh.vertices.length > 100, "renders self-lit lettering onto the custom board");
    assert.ok((mesh.radius ?? 0) > 0.7, "sets culling radius so TrafficInstance occlusion never drops the board");
  });

  it("mounts live boards both on the Friedrichstrasse platform and over its stairs", () => {
    const mounts = berlinFriedrichstrasseBoards(cityMap("berlin"));
    const platform = mounts.filter((m) => m.id.includes("-gl5-") || m.id.includes("-gl6-"));
    const stairs = mounts.filter((m) => m.id.includes("-stair-"));
    assert.equal(platform.length, 4);
    assert.ok(stairs.length >= 2, `expected stair-head departure boards, got ${stairs.length}`);
  });

  it("resolves live S-Bahn service circuits from baked Berlin city transit when nativeWorld is absent", () => {
    const circuits = resolveTransitCircuits(berlinSociety(), 5);
    assert.ok(circuits, "expected resolved circuits for berlinSociety()");
    for (const id of ["line-s3", "line-s5", "line-s7", "line-s9"]) {
      const stops = circuits[id]?.stops.map((s) => s.id) ?? [];
      assert.ok(stops.includes("friedrichstrasse"), `${id} missing westbound friedrichstrasse stop`);
      assert.ok(stops.includes("friedrichstrasse-r"), `${id} missing eastbound friedrichstrasse-r stop`);
    }
  });

  it("displays delayed and cancelled train statuses and uses bright daytime self-lit contrast", () => {
    const delayedAndCancelled: LiveTransitVehicle[] = [
      { id: "s7/1", service: "line-s7", stop: "hauptbahnhof", waiting: true, dwellSince: 80, dwellUntil: 94 },
      { id: "s5/1", service: "line-s5", nextStop: "friedrichstrasse-r", progress: 0.5, cancelled: true },
    ];
    const rows = computePlatformDepartures(track6Spec, services, delayedAndCancelled, 88, 5, 2);
    assert.equal(rows.length, 2);
    const s5 = rows.find((r) => r.vehicleId === "s5/1")!;
    const s7 = rows.find((r) => r.vehicleId === "s7/1")!;
    assert.equal(s5.status, "cancelled");
    assert.equal(formatDepartureMinutes(s5.remainingSeconds, s5.atPlatform, s5.status), "cancelled");
    assert.equal(s7.status, "delayed");
    assert.equal(formatDepartureMinutes(s7.remainingSeconds, s7.atPlatform, s7.status), "delayed");

    const mount = berlinFriedrichstrasseBoards()[1]!;
    const mesh = buildDepartureBoardMesh(mount, rows);
    let maxText = 0;
    for (let i = 0; i < mesh.vertices.length; i += 6) {
      maxText = Math.max(maxText, mesh.vertices[i + 3]!);
    }
    assert.ok(maxText > 1.2, `expected backlit daytime lettering, got max R=${maxText}`);
  });

  it("enables Berlin live boards while keeping shared city themes ready and non-Berlin mounts switched off", () => {
    const otherCities = [
      ["amsterdam", amsterdamSociety(), AMSTERDAM_NS_BOARD_THEME],
      ["tokyo", tokyoSociety(), TOKYO_JR_BOARD_THEME],
      ["paris", parisSociety(), PARIS_RATP_BOARD_THEME],
      ["new-york", newYorkSociety(), NEW_YORK_MTA_BOARD_THEME],
      ["buenos-aires-almagro", buenosAiresAlmagroSociety(), BUENOS_AIRES_SUBTE_BOARD_THEME],
    ] as const;

    for (const [cityId, society, expectedTheme] of otherCities) {
      assert.equal(cityDepartureTheme(cityId), expectedTheme);
      const map = cityMap(cityId);
      assert.deepEqual(cityDepartureBoards(cityId, map), [], `${cityId} mounts stay switched off until photo-matched`);
      const circuits = resolveTransitCircuits(society, 15);
      assert.ok(circuits, `${cityId} missing resolved transit circuits`);
      const sampleService = Object.keys(circuits)[0]!;
      const sampleStop = circuits[sampleService]!.stops[0]!.id;
      const mount: DepartureBoardMount = {
        id: `${cityId}-sample`,
        spec: { stationId: cityId, platformLabel: cityId, stopIds: [sampleStop], services: [sampleService] },
        at: [0, 4, 0], heading: 0, widthMetres: 1.4, heightMetres: 0.48, depthMetres: 0.18, theme: expectedTheme,
      };
      const live: LiveTransitVehicle[] = [
        { id: `${sampleService}/1`, service: sampleService, nextStop: sampleStop, progress: 0.5, waiting: false },
      ];
      const instances = stationDepartureBoardInstances([mount], circuits, live, 120, 15);
      assert.equal(instances.length, 1);
      assert.ok((instances[0]!.mesh?.vertices.length ?? 0) > 120, `${cityId} board mesh missing lettering`);
      assert.ok((instances[0]!.mesh?.radius ?? 0) > 0.7, `${cityId} board missing culling radius`);
    }

    // Rome in Builder is ancient Rome (no rail lines); verify its modern Trenitalia/RFI theme is ready and localized.
    assert.equal(cityDepartureTheme("rome"), ROME_RFI_BOARD_THEME);
    assert.equal(formatDepartureMinutes(120, false, "delayed", ROME_RFI_BOARD_THEME.labels), "ritardo");
    assert.equal(formatDepartureMinutes(120, false, "cancelled", ROME_RFI_BOARD_THEME.labels), "cancellato");
  });
});
