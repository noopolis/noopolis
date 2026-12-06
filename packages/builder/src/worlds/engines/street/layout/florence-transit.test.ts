import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  MAX_WORLD_UTF8_BYTES, compileProject, insideRing, utf8ByteLength, validateSociety, type SimWorld,
} from "@noopolis/model";
import { florenceSociety } from "../../../../simulation/catalog/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { cityMap } from "./city-map-data.ts";
import { lineIndex } from "./city-map-plane.ts";
import { passingTrains } from "./city-map-trains.ts";
import { cityTransit } from "./city-transit-data.ts";
import { CITY_TRANSIT_VERSION, CITY_UNIT } from "./city-transit-format.ts";
import { cityMapFiles } from "#city-maps";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

describe("Florence real public transport", () => {
  it("per-line stop counts, colours, models and path sanity hold on mapped tracks and streets", () => {
    const raw = cityMapFiles("florence")?.transit;
    assert.ok(raw, "florence has transit.json");
    expect(raw.version).toBe(CITY_TRANSIT_VERSION);
    expect(raw.unit).toBe(CITY_UNIT);
    expect(raw.attribution).toMatch(/OpenStreetMap/);

    const transit = cityTransit("florence");
    assert.ok(transit);
    const map = cityMap("florence");
    const tramIdx = lineIndex(map.rails.filter((r) => r.kind === "tram").map((r) => r.points));
    const drivableKinds = new Set(["main", "street", "service", "pedestrian", "busway"]);
    const drivableWayIdx = lineIndex(map.ways.filter((w) => drivableKinds.has(w.kind)).map((w) => w.points));

    const expected: Record<string, { ref: string; mode: "tram" | "bus"; minStops: number; model: string }> = {
      t1: { ref: "T1", mode: "tram", minStops: 3, model: "sirio-tram" },
      t2: { ref: "T2", mode: "tram", minStops: 7, model: "sirio-tram" },
      "bus-c1": { ref: "C1", mode: "bus", minStops: 14, model: "at-minibus" },
      "bus-c2": { ref: "C2", mode: "bus", minStops: 14, model: "at-minibus" },
      "bus-c3": { ref: "C3", mode: "bus", minStops: 14, model: "at-minibus" },
      "bus-c4": { ref: "C4", mode: "bus", minStops: 14, model: "at-minibus" },
      "bus-6": { ref: "6", mode: "bus", minStops: 12, model: "at-bus" },
      "bus-11": { ref: "11", mode: "bus", minStops: 8, model: "at-bus" },
      "bus-14": { ref: "14", mode: "bus", minStops: 9, model: "at-bus" },
      "bus-23": { ref: "23", mode: "bus", minStops: 14, model: "at-bus" },
    };

    expect(transit.lines.length).toBe(Object.keys(expected).length);
    for (const [lineId, spec] of Object.entries(expected)) {
      const line = transit.lines.find((l) => l.id === lineId);
      assert.ok(line, `missing Florence line ${lineId}`);
      expect(line.ref).toBe(spec.ref);
      expect(line.mode).toBe(spec.mode);
      expect(line.vehicleModel).toBe(spec.model);
      expect(line.stops.length, `${lineId} stops`).toBeGreaterThanOrEqual(spec.minStops);
      expect(line.points.length, `${lineId} path`).toBeGreaterThanOrEqual(line.stops.length);
      expect(line.colour).toMatch(/^#[0-9A-F]{6}$/);
      expect(line.headway.peak).toBeGreaterThan(0);
      expect(line.headway.offPeak).toBeGreaterThanOrEqual(line.headway.peak);

      for (const stop of line.stops) {
        expect(insideRing(stop.at, map.outline), `${lineId} stop ${stop.name} inside extent`).toBe(true);
        if (line.mode === "tram") {
          expect(!!tramIdx.near(stop.at, 3), `${lineId} stop ${stop.name} on mapped tram tracks`).toBe(true);
        } else {
          expect(!!drivableWayIdx.near(stop.at, 5), `${lineId} stop ${stop.name} on mapped drivable street`).toBe(true);
        }
      }
      for (let i = 1; i < line.points.length; i++) {
        const a = line.points[i - 1]!, b = line.points[i]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        expect(len, `${lineId} seg ${i} length`).toBeLessThan(200);
        const steps = Math.max(2, Math.ceil(len / 20));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const pt: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          expect(insideRing(pt, map.outline), `${lineId} seg ${i} inside extent`).toBe(true);
          if (line.mode === "tram") {
            expect(!!tramIdx.near(pt, 3), `${lineId} seg ${i} on mapped tram tracks`).toBe(true);
          } else {
            expect(!!drivableWayIdx.near(pt, 5), `${lineId} seg ${i} on mapped drivable street`).toBe(true);
          }
        }
      }
    }

    // Santa Maria Novella operates as a 4-track heavy-rail terminus on the mapped rails.
    const trains = passingTrains(map);
    expect(trains.length).toBe(4);
    expect(trains.every((train) => train.terminus)).toBe(true);
  });

  it("lowers Florence real lines to Simfile 0.2 under 1 MB with zero warnings and transfer hubs", () => {
    const files = compileProject(validateSociety(florenceSociety()), liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as { warnings: string[] };
    const simfile = String(files["preview/Simfile"]);
    assert.deepEqual(session.warnings, []);
    assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, `Florence Simfile ${utf8ByteLength(simfile)} > 1 MB`);

    const world = parse(simfile) as SimWorld;
    const services = Object.entries(world.services ?? {});
    assert.equal(services.length, 10);
    for (const [, svc] of services) {
      assert.ok((svc.capacity ?? 0) >= 50);
      assert.ok(svc.stops.length >= 2);
    }
    for (const hub of [
      "hub-fortezza",
      "hub-valfonda-stazione-santa-maria-novella",
      "hub-alamanni-stazione-santa-maria-novella",
      "hub-panzani-unita",
      "hub-pitti",
    ]) {
      assert.ok(world.places?.[hub], `Florence installs hub ${hub}`);
      assert.equal(typeof world.places?.[hub]?.at, "number", `${hub} bound to walk node`);
    }
    const run = createSession(sessionInput(files));
    assert.deepEqual(run.warnings, []);
  });

  it("Florence crowd rides both tramvia and Autolinee Toscane buses during 07:45-08:00 rush hour", () => {
    const copy = structuredClone(florenceSociety());
    copy.liveSession = { ...copy.liveSession, startMinute: 465 };
    const files = compileProject(validateSociety(copy), liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as {
      transitLines?: Record<string, { ref: string; mode: string }>;
    };
    const input = sessionInput(files);
    const run = createSession(input);
    const ticksTo800 = Math.round(15 / (input.minutesPerTick ?? 1));

    const modesRidden = new Set<string>();
    const linesRidden = new Set<string>();
    let crowdBoardings = 0;
    let at800CrowdRiders = 0;
    const at800Lines = new Set<string>();

    for (let tick = 1; tick <= ticksTo800; tick++) {
      const out = run.step();
      for (const body of out.sample.bodies ?? []) {
        const lineId = body.service ?? body.id.split("/")[0] ?? "";
        const meta = session.transitLines?.[lineId];
        if (!meta) continue;
        const pax = body.passengers ?? [];
        if (!pax.length) continue;
        modesRidden.add(meta.mode);
        linesRidden.add(meta.ref);
        for (const p of pax) if (p.includes(".")) crowdBoardings++;
        if (tick === ticksTo800) {
          at800Lines.add(meta.ref);
          for (const p of pax) if (p.includes(".")) at800CrowdRiders++;
        }
      }
    }

    assert.ok(modesRidden.has("tram"), `expected tram riders (saw ${[...modesRidden].join(", ")})`);
    assert.ok(modesRidden.has("bus"), `expected bus riders (saw ${[...modesRidden].join(", ")})`);
    assert.ok(linesRidden.size >= 5, `expected riders across >= 5 lines (saw ${[...linesRidden].join(", ")})`);
    assert.ok(crowdBoardings > 0 && at800CrowdRiders > 0, `expected crowd riders at 08:00 (got ${at800CrowdRiders})`);
    assert.ok(at800Lines.size >= 4, `expected >= 4 active lines at 08:00 (got ${at800Lines.size})`);
  }, 120_000);

  it("Florence named residents ride real tramvia and bus lines on cross-centre commutes", () => {
    const society = validateSociety(florenceSociety());
    society.liveSession = { ...society.liveSession, startMinute: 420 };
    delete society.population;
    const files = compileProject(society, liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as {
      transitLines?: Record<string, { ref: string; mode: string }>;
    };
    const input = sessionInput(files);
    const run = createSession(input);
    const totalTicks = Math.round(180 / (input.minutesPerTick ?? 1));

    const namedRides = new Map<string, Set<string>>();
    for (let tick = 1; tick <= totalTicks; tick++) {
      const out = run.step();
      for (const body of out.sample.bodies ?? []) {
        const lineId = body.service ?? body.id.split("/")[0] ?? "";
        const meta = session.transitLines?.[lineId];
        if (!meta) continue;
        for (const pax of body.passengers ?? []) {
          if (pax.includes(".")) continue;
          let set = namedRides.get(pax);
          if (!set) namedRides.set(pax, (set = new Set()));
          set.add(meta.ref);
        }
      }
    }
    const allRefs = new Set([...namedRides.values()].flatMap((s) => [...s]));
    assert.ok(namedRides.size >= 3, `expected >= 3 named Florence residents riding transit (got ${namedRides.size})`);
    assert.ok(allRefs.size >= 3, `expected named residents across >= 3 real lines (saw ${[...allRefs].join(", ")})`);
  }, 120_000);
});
