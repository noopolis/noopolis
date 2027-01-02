// Reproduce a controlled walk on each intact map. No provider or UI is involved.
// Exercise the compiled module and compare its positions with two independent
// consumers. Being far apart is a finding, never a reason to omit a result.
import assert from "node:assert/strict";
import { auditBehavior, bodyRecorder, buildBehaviorTrace, validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { createEncounterTracker, encounterMetersPerUnit, engineModule, prepareSession, travelReceipts,
  type LiveSession, type SessionInput } from "../src/simulation/live/index.ts";

const routes = [
  ["amsterdam", 440, 15, "anneke-de-vries", "pieter-de-vries", "home-de-vries", "dam-square"],
  ["berlin", 380, 15, "stefan-becker", "katrin-becker", "home-becker", "hauptbahnhof"],
  ["florence", 440, 20, "marco-conti", "elena-conti", "home-conti", "duomo"],
  ["paris", 440, 15, "claire-moreau", "julien-moreau", "home-moreau", "hotel-dieu"],
  ["rome", 435, 30, "toga-08", "valeria-severina", "domus-valerii", "rome-curia"],
  ["tokyo", 380, 20, "kenji-takahashi", "yuko-takahashi", "home-takahashi", "tokyo-station"],
] as const;

async function walk([city, startMinute, step, left, right, home, to]: typeof routes[number]) {
  const society = validateSociety(registryDocument("society/" + city));
  const agents = [left, right], ticks = 3600 / step + 2, depart = 120 / step;
  const project = { ...society, liveSession: { ...society.liveSession, agents, ownChoice: true, startMinute, ticks, simSecondsPerTick: step } };
  const { input, error } = prepareSession(project);
  assert.ok(input, error);
  const module = "data:text/javascript;base64," + Buffer.from(engineModule(input.settings)).toString("base64");
  const { createSession } = await import(module) as { createSession(input: SessionInput): LiveSession };
  const run = createSession(input), tracker = createEncounterTracker(project);
  const sent = agents.map(actor => ({ actor, act_id: "mind-pair-" + actor, with: [actor === left ? right : left], to }));
  const events: Record<string, unknown>[] = [], frames = [], arrived = new Map<string, number>();
  const metersPerWorldUnit = encounterMetersPerUnit(project);
  let overlaps = 0, contact = 0;
  for (let tick = 0; tick < ticks && !run.done; tick++) {
    if (tick === depart) {
      run.act(sent);
      for (const { actor, act_id, ...goal } of sent)
        events.push({ agent: actor, actId: act_id, kind: "trip-request", mode: "go", tick: tick - 1, ...goal });
    }
    const { frame, actResults } = run.step();
    assert.equal(frame.tick, tick);
    const pair = agents.map(id => {
      const resident = frame.agents.find(a => a.id === id);
      assert.ok(resident, city + " missing " + id);
      return resident;
    });
    const heard = tracker.detect(pair, new Set(), tick).get(left)?.some(x => x.id === right);
    if (tick < depart) {
      assert.ok(pair.every(a => a.place === home), city + " departed before a request");
      continue;
    }
    for (const r of travelReceipts(actResults)) {
      const act = sent.find(a => a.act_id === r.actId);
      if (!act) continue;
      assert.ok(r.accepted, city + " refused " + r.actId);
      events.push({ agent: act.actor, tick, kind: "trip-result", ...r });
    }
    frames.push({ tick, agents: pair, metersPerWorldUnit });
    for (const a of pair) if (a.place === to && !arrived.has(a.id)) arrived.set(a.id, (tick - depart) * step);
    if (arrived.size === 2) break;
    if (pair.every(a => !a.place && a.to === to)) {
      overlaps++;
      if (heard) contact++;
    }
  }
  assert.equal(arrived.size, 2, city + " incomplete arrivals");
  const recorder = bodyRecorder({ events, step });
  for (const frame of frames) recorder.ingest(frame);
  const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: step, body: recorder.record, durationSec: ticks * step });
  const { rows, summary } = auditBehavior(trace).actions.walkingPairs;
  assert.equal(summary.confirmed, 2);
  assert.equal(summary.pairs, 1);
  assert.equal(summary.overlap, overlaps);
  assert.equal(summary.unknown, 0, city + " missing coordinates");
  assert.equal(summary.measured - summary.outside, contact, city + " disagreement with encounter tracking");
  console.log(JSON.stringify({ city, step, to, arrivalSec: Object.fromEntries(arrived), pair: rows[0] }));
}

const cities = process.argv.slice(2);
for (const city of cities) assert.ok(routes.some(([id]) => city === id), "Unknown city " + city);
for (const route of routes) if (!cities.length || cities.includes(route[0])) await walk(route);
