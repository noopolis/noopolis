// A resident its mind steers walks where its go acts send it; a resident on the world's routine refuses them.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validateSociety, type Society } from "@noopolis/model";
import { afterAll, test } from "vitest";
import { registryDocument } from "../catalog/index.ts";
import { liveChecks, projectFiles } from "../export/index.ts";
import { engineFiles, engineSource } from "../live/live-engine.ts";
import { travelReceipts } from "../live/live-acts.ts";
import { sessionInput } from "../live/live-input.ts";
import { prepareSession } from "../live/session-compile.ts";
import type { LiveSession } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-steered-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const engine = path.join(dir, "engine.mjs");
await writeFile(engine, liveChecks('{"ticks":30,"world":"Simfile"}')["preview/engine.mjs"] ?? "");
const { createSession } = (await import(pathToFileURL(engine).href)) as { createSession(input: SessionInput): LiveSession };

function goToMarket(agents?: string[]): { results: unknown[]; trail: string[] } {
  const project: Society = validateSociety(registryDocument("skin/metropolis"));
  if (agents) project.liveSession = { ...project.liveSession, agents };
  const session = createSession(sessionInput(projectFiles(project)));
  session.step();
  session.act([{ actor: "mina-lin", to: "east-market", act_id: "mind-mina-lin-0" }]);
  const results: unknown[] = [], trail: string[] = [];
  for (let i = 0; i < 30; i += 1) {
    const step = session.step();
    results.push(...step.actResults.filter((result) => JSON.stringify(result).includes("mind-mina-lin-0")));
    const mina = step.frame.agents.find((agent) => agent.id === "mina-lin");
    trail.push(mina?.place ?? "walking to " + mina?.to);
  }
  return { results, trail };
}

test("a steered resident leaves home, walks and arrives where its mind sent it", () => {
  const { results, trail } = goToMarket(["mina-lin"]);
  assert.deepEqual(results, [{ accepted: true, act_id: "mind-mina-lin-0", apply_tick: 1, event_id: (results[0] as { event_id: string }).event_id }]);
  assert.equal(trail[0], "walking to east-market");
  assert.ok(trail.indexOf("east-market") > 1, trail.join(", "));
  assert.equal(trail.at(-1), "east-market");
});

test("a resident on the world's routine is not moved by a mind", () => {
  const { results, trail } = goToMarket();
  assert.deepEqual(results, [{ accepted: false, act_id: "mind-mina-lin-0", code: "not_authorized" }]);
  assert.ok(!trail.includes("east-market"));
});

test("a downloaded pedestrian session independently chooses the same walking build and preserves each decision", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const settings = { ...project.liveSession, startMinute: 560, ticks: 300, simSecondsPerTick: 1 };
  const ordinary = sessionInput(projectFiles({ ...project, liveSession: { ...settings, agents: [] } }));
  const files = projectFiles({ ...project, liveSession: { ...settings, agents: ["tomas", "lucia"] } });
  const input = sessionInput(files), settingsText = files["live-session.json"];
  assert.equal(typeof settingsText, "string");
  assert.equal(ordinary.settings.steeredWalking, undefined);
  assert.equal(input.settings.steeredWalking, true);
  const built = engineFiles(input.settings), checks = liveChecks(String(settingsText));
  const code = checks["preview/engine.mjs"], versions = checks["preview/engine-versions.json"];
  assert.ok(code && versions);
  assert.equal(code, built.module);
  assert.deepEqual(JSON.parse(versions), built.versions);
  const digest = (value: string) => createHash("sha256").update(value).digest("hex");
  assert.equal(built.versions.sha256, digest(code));
  assert.equal(built.versions.workerSha256, digest(engineSource(input.settings)));
  assert.equal(engineFiles(ordinary.settings).module, engineFiles().module);
  const file = path.join(dir, "pedestrian.mjs");
  await writeFile(file, code);
  const walk = await import(pathToFileURL(file).href) as { createSession(input: SessionInput): LiveSession };
  const live = walk.createSession(input);
  const stopped = new Set<string>();
  for (let tick = 0; tick <= 270; tick++) {
    if (tick === 5) live.act([{ actor: "tomas", to: "absent-place", act_id: "mind-tomas-4" }]);
    if (tick === 11) live.act([{ actor: "tomas", to: "home-vega", act_id: "visit" }]);
    if (tick === 50) live.act([{ actor: "tomas", to: "dia-market", act_id: "mind-tomas-49", replan: true, with: ["lucia"] }]);
    const { frame, actResults } = live.step();
    if (tick === 5) assert.deepEqual(travelReceipts(actResults), [{ actId: "mind-tomas-4", accepted: false, code: "unknown_place" }]);
    if (tick === 50) assert.deepEqual(travelReceipts(actResults), [{ actId: "mind-tomas-49", accepted: true }]);
    const tomas = frame.agents.find(a => a.id === "tomas");
    if (tick === 49) assert.equal(tomas?.to, "home-vega");
    if (tick === 50) assert.equal(tomas?.to, "dia-market");
    if (tick >= 50 && tomas?.place) stopped.add(tomas.place);
    const lucia = frame.agents.find(a => a.id === "lucia");
    assert.equal(lucia?.place, "home-vega", "an invitation or a visit never walks the other person");
  }
  assert.deepEqual([...stopped], ["dia-market"]);
});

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
