import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { CITY_UNIT, MAX_WORLD_UTF8_BYTES, compileProject, utf8ByteLength, validateSociety, type SimWorld } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/amsterdam-society.ts";
import { berlinSociety } from "../../../../simulation/catalog/berlin-society.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { streetContext } from "../../../contract/index.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

test("Berlin and Amsterdam lower baked OSM transit networks to valid Simfile 0.2 services under 1 MB", () => {
  for (const [city, society, minLines, expectedHubs] of [
    ["berlin", berlinSociety(), 15, ["hub-friedrichstrasse", "hub-hauptbahnhof", "hub-alexanderplatz", "hub-unter-den-linden"]],
    ["amsterdam", amsterdamSociety(), 12, ["hub-centraal-station", "hub-dam", "hub-waterlooplein"]],
  ] as const) {
    const files = compileProject(validateSociety(society), liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as {
      warnings: string[];
      transitLines?: Record<string, { ref: string; mode: string; capacity: number }>;
    };
    const simfile = String(files["preview/Simfile"]);
    assert.deepEqual(session.warnings, [], city + " compiles with zero warnings");
    assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, city + " under 1 MB");

    const world = parse(simfile) as SimWorld;
    const services = Object.entries(world.services ?? {});
    assert.ok(services.length >= minLines, `${city} has ${services.length} services`);
    for (const [, svc] of services) {
      assert.ok((svc.capacity ?? 0) >= 50, "every real line declares vehicle capacity");
      assert.ok(svc.stops.length >= 2, "every real line has ordered stops");
    }
    for (const hub of expectedHubs) {
      assert.ok(world.places?.[hub], `${city} installs transfer hub ${hub}`);
      assert.equal(typeof world.places?.[hub]?.at, "number", `${hub} is bound to a walk node`);
    }
    // Session validates cleanly in the real Simfile 0.2 runtime.
    const run = createSession(sessionInput(files));
    assert.deepEqual(run.warnings, [], city + " runtime has zero warnings");
  }
});

test("a Berlin resident living far from work rides the S-Bahn or U-Bahn with a transfer and most >1.5 km rush-hour trips use transit", () => {
  const society = validateSociety(berlinSociety());
  society.liveSession = { ...society.liveSession, startMinute: 420 };
  delete society.population;
  const files = compileProject(society, liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { ref: string; mode: string }>;
  };
  const input = sessionInput(files);
  const run = createSession(input);
  const totalTicks = Math.round(120 / input.minutesPerTick);

  const actorRides = new Map<string, { lineId: string; ref: string; mode: string }[]>();
  const prevVehicle = new Map<string, string>();
  for (let tick = 1; tick <= totalTicks; tick++) {
    const out = run.step();
    for (const body of out.sample.bodies ?? []) {
      const lineId = body.service ?? body.id.split("/")[0] ?? "";
      const meta = session.transitLines?.[lineId];
      if (!meta) continue;
      for (const pax of body.passengers ?? []) {
        if (prevVehicle.get(pax) === body.id) continue;
        prevVehicle.set(pax, body.id);
        const list = actorRides.get(pax) ?? [];
        list.push({ lineId, ref: meta.ref, mode: meta.mode });
        actorRides.set(pax, list);
      }
    }
  }

  const ctx = streetContext(society)();
  assert.ok(ctx);
  let longTotal = 0;
  let longTransit = 0;
  const railTransfers: string[] = [];

  for (const person of society.people) {
    const first = person.trips?.[0];
    if (!first) continue;
    const a = ctx.locate(first.from, person.id);
    const b = ctx.locate(first.to, person.id);
    const pa = a?.door ?? a?.at;
    const pb = b?.door ?? b?.at;
    if (!pa || !pb) continue;
    const distM = Math.hypot((pa[0] ?? 0) - (pb[0] ?? 0), (pa[2] ?? 0) - (pb[2] ?? 0)) * CITY_UNIT;
    const depH = Number(first.departure.split(":")[0]);
    const rides = actorRides.get(person.id) ?? [];
    if (distM >= 1500 && depH >= 7 && depH <= 9) {
      longTotal++;
      if (rides.length > 0) longTransit++;
      const railLegs = rides.filter((r) => r.mode === "train" || r.mode === "subway");
      if (new Set(railLegs.map((r) => r.lineId)).size >= 2) {
        railTransfers.push(`${person.id}: ${railLegs.map((r) => r.ref).join(" -> ")}`);
      }
    }
  }

  assert.ok(longTotal >= 10, `expected >= 10 long rush-hour trips (got ${longTotal})`);
  assert.ok(longTransit > longTotal * 0.6, `expected most >1.5 km trips on transit (${longTransit}/${longTotal})`);
  assert.ok(railTransfers.length >= 1, `expected at least one S-Bahn/U-Bahn transfer on a long commute (got ${railTransfers.join(", ")})`);
}, 120_000);

test("Berlin and Amsterdam crowds and residents ride multiple real lines at 08:00 rush hour", () => {
  for (const [city, society, requiredModes] of [
    ["berlin", berlinSociety(), ["train", "subway", "tram", "bus"]],
    ["amsterdam", amsterdamSociety(), ["tram", "subway", "bus"]],
  ] as const) {
    const copy = structuredClone(society);
    copy.liveSession = { ...copy.liveSession, startMinute: 465 };
    const files = compileProject(validateSociety(copy), liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as {
      transitLines?: Record<string, { ref: string; mode: string }>;
    };
    const input = sessionInput(files);
    const run = createSession(input);
    const ticksTo800 = Math.round(15 / input.minutesPerTick);

    const modesRidden = new Set<string>();
    const linesRidden = new Set<string>();
    let crowdBoardings = 0;
    let at800Riders = 0;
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
        for (const p of pax) {
          if (p.includes(".")) crowdBoardings++;
        }
        if (tick === ticksTo800) {
          at800Riders += pax.length;
          at800Lines.add(meta.ref);
          for (const p of pax) {
            if (p.includes(".")) at800CrowdRiders++;
          }
        }
      }
    }

    for (const mode of requiredModes) {
      assert.ok(modesRidden.has(mode), `${city} should have riders on ${mode} (saw ${[...modesRidden].join(", ")})`);
    }
    assert.ok(linesRidden.size >= 5, `${city} should have riders across >= 5 lines (saw ${linesRidden.size})`);
    assert.ok(crowdBoardings > 0 && at800CrowdRiders > 0, `${city} crowd must ride real lines at 08:00`);
    assert.ok(at800Riders >= 10 && at800Lines.size >= 4, `${city} at 08:00: ${at800Riders} riders across ${at800Lines.size} lines`);
  }
}, 120_000);
