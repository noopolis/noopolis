import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT, MAX_WORLD_UTF8_BYTES, compileProject, parseProjectWorld, type SimWorld, type Society, setOwnChoice, utf8ByteLength, validateSociety } from "@noopolis/model";
import { amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety } from "../../../../simulation/cities/index.ts";
import { engineModule, liveSessionFiles, sessionInput, type LiveSession, type SessionInput } from "../../../../simulation/live/index.ts";
import { streetContext } from "./street-paths-context.ts";

/** Where people decide for themselves, a stop stands on the street and each place keeps its own doorway. */
function checkStationAccess(society: Society, doors: readonly string[]): SimWorld {
  const project = validateSociety(society);
  setOwnChoice(project, true);
  const { world } = parseProjectWorld(compileProject(project, liveSessionFiles), "preview/Simfile");
  const links = world.navigation?.links ?? [];
  for (const id of doors) {
    const door = world.places?.[id]?.at;
    assert.ok(typeof door === "number" && links.some(([a, b, section]) =>
      (door === a || door === b) && section === "walk/doorway/" + id), id + " keeps its own doorway");
  }
  const streets = new Set(links.flatMap(([a, b, section]) => typeof section === "string" && section.startsWith("walk/")
    && !/^walk\/(entry|doorway|entrance|park-path|door|stairs|threshold)\//.test(section) ? [a, b] : []));
  for (const [id, place] of Object.entries(world.places ?? {})) {
    if (id.startsWith("hub-")) assert.ok(streets.has(place.at), id + " has public street access");
  }
  return world;
}

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

test("Berlin, Amsterdam, Paris and Tokyo lower baked OSM transit networks to valid Simfile 0.2 services under 1 MB", () => {
  for (const [city, society, minLines, expectedHubs] of [
    ["berlin", berlinSociety(), 15, ["hub-friedrichstrasse", "hub-hauptbahnhof", "hub-alexanderplatz", "hub-unter-den-linden"]],
    ["amsterdam", amsterdamSociety(), 15, ["hub-centraal-station", "hub-dam", "hub-waterlooplein"]],
    ["paris", parisSociety(), 20, ["hub-chatelet", "hub-chatelet-les-halles", "hub-gare-de-lyon", "hub-charles-de-gaulle-etoile"]],
    ["tokyo", tokyoSociety(), 15, ["hub-tokyo", "hub-kanda", "hub-yurakucho", "hub-akihabara", "hub-ginza", "hub-otemachi", "hub-nihombashi"]],
  ] as const) {
    const files = compileProject(validateSociety(society), liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as {
      warnings: string[];
      transitLines?: Record<string, { ref: string; mode: string; capacity: number }>;
    };
    const simfile = String(files["preview/Simfile"]);
    assert.deepEqual(session.warnings, [], city + " compiles with zero warnings");
    assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, city + " under 1 MB");

    const world = parseProjectWorld(files, "preview/Simfile").world;
    // Building lifts (the Fernsehturm's, the Eiffel Tower's) are services too; the real lines are the session's transitLines.
    const services = Object.entries(world.services ?? {}).filter(([id]) => session.transitLines?.[id]);
    assert.ok(services.length >= minLines, `${city} has ${services.length} real lines`);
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
  const totalTicks = Math.round(120 / (input.minutesPerTick ?? 1));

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
    const pa = a && "door" in a && a.door ? a.door : a?.at;
    const pb = b && "door" in b && b.door ? b.door : b?.at;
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

test("Paris named residents ride real Metro, RER and bus lines on morning commutes", () => {
  const society = validateSociety(parisSociety());
  society.liveSession = { ...society.liveSession, startMinute: 420 };
  delete society.population;
  const files = compileProject(society, liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { ref: string; mode: string }>;
  };
  const input = sessionInput(files);
  const run = createSession(input);
  const totalTicks = Math.round(120 / (input.minutesPerTick ?? 1));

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

  const linesUsed = new Set<string>();
  const modesUsed = new Set<string>();
  for (const rides of actorRides.values()) {
    for (const ride of rides) {
      linesUsed.add(ride.lineId);
      modesUsed.add(ride.mode);
    }
  }
  assert.ok(actorRides.size >= 8, `expected >= 8 named Paris residents riding real transit (got ${actorRides.size})`);
  assert.ok(linesUsed.size >= 4, `expected named Paris residents across >= 4 real lines (got ${[...linesUsed].join(", ")})`);
  assert.ok(modesUsed.has("subway") || modesUsed.has("train"), `expected named Paris residents on Metro or RER (got ${[...modesUsed].join(", ")})`);
}, 120_000);

// Which modes they ride, after the morning ramp, is city-mode-share.test.ts.
test("Berlin and Amsterdam crowds and residents ride multiple real lines at 08:00 rush hour", () => {
  for (const [city, society] of [
    ["berlin", berlinSociety()],
    ["amsterdam", amsterdamSociety()],
  ] as const) {
    const copy = structuredClone(society);
    copy.liveSession = { ...copy.liveSession, startMinute: 465 };
    const files = compileProject(validateSociety(copy), liveSessionFiles);
    const session = JSON.parse(String(files["live-session.json"])) as {
      transitLines?: Record<string, { ref: string; mode: string }>;
    };
    const input = sessionInput(files);
    const run = createSession(input);
    const ticksTo800 = Math.round(15 / (input.minutesPerTick ?? 1));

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

    assert.ok(linesRidden.size >= 5, `${city} should have riders across >= 5 lines (saw ${linesRidden.size})`);
    assert.ok(crowdBoardings > 0 && at800CrowdRiders > 0, `${city} crowd must ride real lines at 08:00`);
    assert.ok(at800Riders >= 10 && at800Lines.size >= 4, `${city} at 08:00: ${at800Riders} riders across ${at800Lines.size} lines`);
  }
}, 120_000);

// Which modes it rides, after the morning ramp, is city-mode-share.test.ts.
test("Paris crowd rides multiple real lines at 08:00 rush hour", () => {
  const copy = structuredClone(parisSociety());
  copy.liveSession = { ...copy.liveSession, startMinute: 465 };
  const files = compileProject(validateSociety(copy), liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { ref: string; mode: string }>;
  };
  const { places } = checkStationAccess(parisSociety(), ["tour-eiffel"]);
  assert.ok(typeof places?.["tour-eiffel"]?.at === "number" && typeof places["hub-passy"]?.at === "number");
  assert.notEqual(places["tour-eiffel"].at, places["hub-passy"].at, "Passy station is a separate walk from the tower entrance");
  const input = sessionInput(files);
  const run = createSession(input);
  const ticksTo800 = Math.round(15 / (input.minutesPerTick ?? 1));

  const linesRidden = new Set<string>();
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
      linesRidden.add(meta.ref);
      if (tick === ticksTo800) {
        at800Riders += pax.length;
        at800Lines.add(meta.ref);
        for (const p of pax) if (p.includes(".")) at800CrowdRiders++;
      }
    }
  }

  assert.ok(linesRidden.size >= 8, `paris should have riders across >= 8 lines (saw ${[...linesRidden].join(", ")})`);
  assert.ok(at800CrowdRiders > 50, `paris crowd riders at 08:00 clearly above 33 (got ${at800CrowdRiders})`);
  assert.ok(at800Riders >= 50 && at800Lines.size >= 5, `paris at 08:00: ${at800Riders} riders across ${at800Lines.size} lines`);
}, 120_000);

// A fixture commuter from Kabutocho (Hibiya, Tozai, Ginza and Asakusa lines) to Jinbocho (Shinjuku, Hanzomon and Mita
// lines): no line serves both ends, so the route planner sends them across a transfer.
const FIXTURE_COMMUTER = "kenta-ono";

test("named Tokyo residents ride real JR and subway lines via the route planner during morning rush", () => {
  const society = validateSociety(tokyoSociety());
  society.liveSession = { ...society.liveSession, startMinute: 420 };
  delete society.population;
  const template = society.people.find((person) => person.id === "makoto-hayashi");
  assert.ok(template, "the Hayashi household of Kabutocho");
  const [home, work] = ["home-hayashi", "jinbocho-books"];
  const trip = (id: string, from: string, to: string, departure: string) => ({ id, from, to, departure, minutes: 30, mode: "Walk", channels: [] });
  society.people.push({ ...template, id: FIXTURE_COMMUTER, name: "Kenta Ono", role: "Archivist", teamIds: [home, work],
    story: "Kenta Ono lives in Nihonbashi-Kabutocho and works at the Jinbocho bookshops.",
    trips: [trip("out", home, work, "07:45"), trip("back", work, home, "17:00")] });
  const files = compileProject(society, liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { ref: string; mode: string }>;
  };
  const input = sessionInput(files);
  const run = createSession(input);
  const totalTicks = Math.round(120 / (input.minutesPerTick ?? 1));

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

  const modes = new Set([...actorRides.values()].flatMap((r) => r.map((x) => x.mode)));
  const lines = new Set([...actorRides.values()].flatMap((r) => r.map((x) => x.ref)));
  const commuterLines = new Set((actorRides.get(FIXTURE_COMMUTER) ?? []).map((ride) => ride.ref));
  assert.ok(actorRides.size >= 8, `expected >= 8 named Tokyo residents riding transit (got ${actorRides.size})`);
  assert.ok(modes.has("train") && modes.has("subway"), `expected both train and subway rides (saw ${[...modes].join(", ")})`);
  assert.ok(lines.size >= 5, `expected >= 5 real Tokyo lines ridden by named residents (got ${lines.size})`);
  assert.ok(commuterLines.size >= 2, `expected the Kabutocho to Jinbocho commuter to transfer between lines (rode ${[...commuterLines].join(", ") || "nothing"})`);
}, 120_000);

test("Tokyo crowd and residents ride real JR and subway lines across 08:00 rush hour", () => {
  const copy = structuredClone(tokyoSociety());
  copy.liveSession = { ...copy.liveSession, startMinute: 450 };
  const files = compileProject(validateSociety(copy), liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { ref: string; mode: string }>;
  };
  const input = sessionInput(files);
  const run = createSession(input);
  const ticksTo800 = Math.round(30 / (input.minutesPerTick ?? 1));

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
      for (const p of pax) {
        if (p.includes(".")) crowdBoardings++;
      }
      if (tick === ticksTo800) {
        at800Lines.add(meta.ref);
        for (const p of pax) {
          if (p.includes(".")) at800CrowdRiders++;
        }
      }
    }
  }

  assert.ok(modesRidden.has("train") && modesRidden.has("subway"), `Tokyo should have riders on train and subway (saw ${[...modesRidden].join(", ")})`);
  assert.ok(linesRidden.size >= 7, `Tokyo should have riders across >= 7 lines (saw ${linesRidden.size}: ${[...linesRidden].join(", ")})`);
  assert.ok(crowdBoardings > 0 && at800CrowdRiders >= 10 && at800Lines.size >= 4, `Tokyo crowd at 08:00: ${at800CrowdRiders} riders across ${at800Lines.size} lines`);
}, 120_000);

test("people from beyond Florence's map enter at its real stops, never by car, and ride the trams by 08:00", () => {
  const files = compileProject(validateSociety(florenceSociety()), liveSessionFiles);
  const world = parseProjectWorld(files, "preview/Simfile").world;
  checkStationAccess(florenceSociety(), ["home-marchetti", "home-ferrari", "basilica-santa-croce"]);
  for (const portal of ["map-portal-smn-rail", "map-portal-careggi", "map-portal-novoli"]) {
    assert.equal(typeof world.places?.[portal]?.at, "number", `${portal} is bound to a walk node`);
  }
  const fromPortals = Object.entries(world.cohorts ?? {}).filter(([, cohort]) =>
    Object.values(cohort.anchors ?? {}).flat().some((place) => String(place).startsWith("map-portal-")));
  assert.ok(fromPortals.length > 0, "corridor cohorts anchor at the portals");
  for (const [id, cohort] of fromPortals) assert.notEqual(cohort.policy, "driver-policy", `${id} arrived by train, not by car`);
  const input = sessionInput(files);
  const run = createSession(input);
  const minutesPerTick = input.minutesPerTick ?? 1;
  let riders = 0;
  for (let tick = 1; tick <= Math.round((480 - input.settings.startMinute) / minutesPerTick); tick++) {
    riders = 0;
    for (const body of run.step().sample.bodies ?? []) if (body.mode === "tram") riders += body.passengers?.length ?? 0;
  }
  assert.ok(riders > 0, `Florence trams carry riders at 08:00 (${riders})`);
});
