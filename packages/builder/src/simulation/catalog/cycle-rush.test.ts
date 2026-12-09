// The 08:00 to 09:00 rush in Amsterdam, Berlin and Paris, run headlessly: each city's riders make about the share of
// trips its cited source gives, ride on cycleways, painted lanes and streets shared with cars but never along a
// pavement or a tram bed, keep to a cycle path where one runs along their way rather than ride among the cars,
// and never cross a stop line while the signal there shows red.
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { test } from "vitest";
import { parseWorldSource, validateSociety, type SimOpening } from "@noopolis/model";
import { auditCityCycleRides, type RiddenStretch } from "../../worlds/contract/index.ts";
import { engineModule, prepareSession } from "../live/index.ts";
import type { LiveSession, SessionInput } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

/** The x and z of a navigation node, which the world lists as [x, y, z]. */
function nodeAt(nodes: unknown, i: number): [number, number] {
  const node: unknown = Array.isArray(nodes) ? nodes[i] : undefined;
  assert.ok(Array.isArray(node) && typeof node[0] === "number" && typeof node[2] === "number", `navigation node ${i}`);
  return [node[0], node[2]];
}

const KINDS = ["cycleway", "lane", "street"] as const;

async function rush(city: string) {
  const document = registryDocument(`society/${city}`);
  const input = prepareSession(validateSociety(document)).input;
  assert.ok(input?.settings.trafficCycle, `${city} lowers a cycle network`);
  const meta = input.settings.trafficCycle;
  const { navigation } = parseWorldSource(input.world, input.worldFiles);
  const kindOf = new Map<string, number>(), offsetOf = new Map<string, number>();
  for (const row of meta.links.split(";")) {
    const [from, to, kind = 0, offset = 0] = row.split(",").map(Number);
    kindOf.set(`${from}>${to}`, kind);
    offsetOf.set(`${from}>${to}`, offset);
  }
  const gates = new Map<number, SimOpening>();
  for (const opening of navigation?.openings ?? []) if (opening.node !== undefined && opening.classes?.includes("c")) gates.set(opening.node, opening);
  const red = (node: number, tick: number): boolean => {
    const gate = gates.get(node);
    if (!gate) return false;
    const phase = (((tick - (gate.offset_ticks ?? 0)) % gate.cycle_ticks) + gate.cycle_ticks) % gate.cycle_ticks;
    return phase >= gate.open_ticks;
  };
  const engine: { createSession(input: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = engine.createSession(input);
  const minutesPerTick = input.minutesPerTick ?? 0.25;
  const from = Math.round((480 - input.settings.startMinute) / minutesPerTick), to = from + Math.round(60 / minutesPerTick);
  const trips: Record<string, number> = {}, load = new Map<string, number>(), onKind = [0, 0, 0];
  let entries = 0, redEntries = 0;
  for (let tick = 0; tick < to; tick++) {
    if (tick > 0 && tick % 200 === 0) await new Promise<void>((resolve) => setImmediate(resolve));
    const { frame } = session.step();
    if (tick < from) continue;
    for (const [mode, n] of Object.entries(frame.flows?.trips ?? {})) trips[mode] = (trips[mode] ?? 0) + n;
    for (const link of Object.values(frame.flows?.byLink ?? {})) {
      const key = `${link.from}>${link.to}`, kind = kindOf.get(key), riders = link.byProfile["bike"] ?? 0;
      if (riders && kind !== undefined) { onKind[kind]! += riders; load.set(key, (load.get(key) ?? 0) + riders); }
      const entered = link.entered?.["bike"] ?? 0;
      entries += entered;
      if (entered && red(link.from, frame.tick)) redEntries += entered;
    }
  }
  const nodes = navigation?.["nodes"], stretches: RiddenStretch[] = [];
  for (const [key, riders] of load) {
    const [a = 0, b = 0] = key.split(">").map(Number);
    stretches.push({ a: nodeAt(nodes, a), b: nodeAt(nodes, b), offset: offsetOf.get(key) ?? 0, riders });
  }
  const surfaces = auditCityCycleRides(city, document.mapArea, stretches);
  const samples = Object.values(surfaces).reduce((sum, n) => sum + n, 0);
  const allTrips = Object.values(trips).reduce((sum, n) => sum + n, 0);
  const report = {
    city, trips, bikeShare: (trips["bike"] ?? 0) / allTrips, cited: meta.share,
    riderTicksByLink: Object.fromEntries(KINDS.map((kind, i) => [kind, Math.round(onKind[i]!)])),
    surfaceShare: Object.fromEntries(Object.entries(surfaces).map(([surface, n]) => [surface, n / samples])),
    pavementOrTrack: (surfaces.pavement + surfaces.track) / samples, entries, redEntries,
    // Of the samples where a cycle path runs along the way, the share ridden on it rather than among the cars beside it.
    onPathWherePath: surfaces.cycle / Math.max(1e-9, surfaces.cycle + surfaces.beside),
  };
  // CYCLE_RUSH_OUT names a file the report is appended to, one JSON line per city.
  if (process.env["CYCLE_RUSH_OUT"]) appendFileSync(process.env["CYCLE_RUSH_OUT"], JSON.stringify(report) + "\n");
  return report;
}

for (const [city, low, high] of [["amsterdam", 0.28, 0.38], ["berlin", 0.12, 0.22], ["paris", 0.07, 0.16]] as const) {
  test(`${city} riders at the morning rush keep to cycle links and stop at red`, { timeout: 1_200_000 }, async () => {
    const report = await rush(city);
    assert.ok(report.bikeShare >= low && report.bikeShare <= high, `bike share ${report.bikeShare} within ${low} to ${high}`);
    assert.ok(report.entries > 0, "riders ride");
    assert.equal(report.redEntries, 0, "no rider enters a link from a stop line on red");
    assert.ok(report.pavementOrTrack <= 0.001, `pavement and tram bed share ${report.pavementOrTrack} at most 0.1%`);
    assert.ok(report.onPathWherePath >= 0.75, `riders keep to the cycle path where one runs along their way (${report.onPathWherePath})`);
  });
}
