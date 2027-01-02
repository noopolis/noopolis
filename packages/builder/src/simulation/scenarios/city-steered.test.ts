import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../catalog/index.ts";
import { liveChecks } from "../export/index.ts";
import { travelReceipts, prepareSession, type LiveSession, type SessionInput } from "../live/index.ts";

// Both checks use the city module an exported project actually loads.
const code = liveChecks('{"ticks":160,"world":"Simfile"}')["preview/engine.mjs"];
assert.ok(code);
const { createSession } = await import(/* @vite-ignore */ "data:text/javascript;base64," + Buffer.from(code).toString("base64")) as {
  createSession(input: SessionInput): LiveSession;
};

test("a resident in city traffic can stay past her commute and choose another destination", () => {
  const actor = "anneke-de-vries", home = "home-de-vries", work = "warmoesstraat-care", to = "dam-square";
  const begin = (agents: string[]) => {
    const city = validateSociety(registryDocument("society/amsterdam"));
    const { input, error } = prepareSession({ ...city, liveSession: { ...city.liveSession, agents, startMinute: 440, ticks: 160 } });
    assert.ok(input, error);
    assert.equal(input.settings.steeredWalking, undefined);
    assert.ok(input.settings.trafficSignals?.length);
    assert.equal(input.settings.flowDetail, "v1");
    return createSession(input);
  };
  const routine = begin([]), chosen = begin([actor]);
  let departed = false;
  for (let tick = 0; tick < 80; tick++) {
    const resident = routine.step().frame.agents.find(a => a.id === actor);
    if (resident?.to === work || resident?.place === work) departed = true;
    assert.equal(chosen.step().frame.agents.find(a => a.id === actor)?.place, home);
  }
  assert.ok(departed, "the same resident on a timetable would already be commuting");
  chosen.act([{ actor, to, act_id: "mind-morning-change" }]);
  const sent = chosen.step();
  assert.ok(travelReceipts(sent.actResults).some(r => r.actId === "mind-morning-change" && r.accepted));
  assert.equal(sent.frame.agents.find(a => a.id === actor)?.to, to);
  while (!chosen.done) {
    const resident = chosen.step().frame.agents.find(a => a.id === actor);
    assert.ok(resident);
    assert.notEqual(resident.to, work);
    if (resident.place === to) return;
  }
  assert.fail("the accepted walk never reached Dam Square");
}, 120_000);

test("one of two walkers in city traffic can turn back without turning the other", () => {
  const anneke = "anneke-de-vries", pieter = "pieter-de-vries", home = "home-de-vries", to = "dam-square";
  const city = validateSociety(registryDocument("society/amsterdam"));
  const { input, error } = prepareSession({ ...city, liveSession: { ...city.liveSession,
    agents: [anneke, pieter], startMinute: 440, ticks: 160 } });
  assert.ok(input, error);
  assert.equal(input.settings.steeredWalking, undefined);
  assert.equal(input.settings.flowDetail, "v1");
  const live = createSession(input);
  for (let tick = 0; tick < 80; tick++) live.step();
  live.act([{ actor: anneke, to, with: [pieter], act_id: "mind-walk-a" },
    { actor: pieter, to, with: [anneke], act_id: "mind-walk-p" }]);
  for (let tick = 80; tick < 90; tick++) {
    const step = live.step();
    for (const id of [anneke, pieter]) assert.equal(step.frame.agents.find(a => a.id === id)?.to, to);
  }
  live.act([{ actor: anneke, to: home, replan: true, act_id: "mind-return" }]);
  const turned = live.step();
  assert.deepEqual(travelReceipts(turned.actResults), [{ actId: "mind-return", accepted: true }]);
  assert.equal(turned.frame.agents.find(a => a.id === anneke)?.to, home);
  assert.equal(turned.frame.agents.find(a => a.id === pieter)?.to, to);
  while (!live.done) {
    const { agents } = live.step().frame;
    const a = agents.find(person => person.id === anneke), p = agents.find(person => person.id === pieter);
    assert.ok(a && p);
    assert.notEqual(a.place, to);
    if (a.place === home && p.place === to) return;
  }
  assert.fail("the two residents never reached their separate destinations");
}, 120_000);
