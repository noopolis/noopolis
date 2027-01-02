// Run the same worker protocol through each runtime, including the reply
// immediately after the decision. A final position alone can hide a refusal.
import assert from "node:assert/strict";
import { test, type TestContext } from "vitest";
import { validateSociety } from "@noopolis/model";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { registryDocument } from "../catalog/index.ts";
import { prepareSession, travelReceipts, worldWorkerSource, type BodyAct, type LiveFrame,
  type SessionInput, type WorkerCommand } from "../live/index.ts";

interface Trip {
  actor: string;
  other: string;
  sendAfter: Record<number, BodyAct[]>;
  change: number;
  end: number;
}

async function follow(t: TestContext, input: SessionInput, trip: Trip) {
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true });
  return page.evaluate(({ input, source, trip }) => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const worker = new Worker(url);
    const send = (command: WorkerCommand) => worker.postMessage(command);
    const receipts: unknown[] = [];
    const stops = new Set<string>(), other = new Set<string>(), targets: (string | undefined)[] = [];
    return new Promise<{ receipts: unknown[]; stops: string[]; other: string[]; targets: (string | undefined)[] }>((resolve, reject) => {
      worker.onerror = event => reject(Error(event.message));
      worker.onmessage = ({ data }: MessageEvent<{ type: string; frame: LiveFrame; actResults: unknown[]; message?: string }>) => {
        if (data.type !== "frame") return reject(Error(data.message ?? data.type));
        const { agents, tick } = data.frame, actor = agents.find(person => person.id === trip.actor);
        other.add(agents.find(person => person.id === trip.other)?.place ?? "away");
        receipts.push(...data.actResults);
        const acts = trip.sendAfter[tick];
        if (acts) send({ type: "act", acts });
        if (tick === trip.change || tick === trip.change + 1) targets.push(actor?.to);
        if (tick > trip.change && actor?.place) stops.add(actor.place);
        if (tick >= trip.end) return resolve({ receipts, stops: [...stops], other: [...other], targets });
        send({ type: "step" });
      };
      send({ type: "open", input });
    }).finally(() => { worker.terminate(); URL.revokeObjectURL(url); });
  }, { input, source: worldWorkerSource(input.settings), trip });
}

test("the worker changes destination on the stairs and never moves an idle invitee", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 45000,
}, async t => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const { input, error } = prepareSession({ ...project, liveSession: {
    ...project.liveSession, ownChoice: true, agents: ["tomas", "lucia"], ticks: 300, startMinute: 560, simSecondsPerTick: 1,
  } });
  assert.ok(input, error);
  assert.equal(input.settings.steeredWalking, true);
  const actor = "tomas", other = "lucia";
  const { receipts, ...route } = await follow(t, input, { actor, other, change: 49, end: 270, sendAfter: {
    4: [{ actor, act_id: "mind-tomas-4", to: "absent-place" }],
    10: [{ actor, act_id: "visit", to: "home-vega" }],
    49: [{ actor, act_id: "mind-tomas-49", to: "dia-market", replan: true, with: [other] }],
  } });
  assert.deepEqual(travelReceipts(receipts), [
    { actId: "mind-tomas-4", accepted: false, code: "unknown_place" },
    { actId: "mind-tomas-49", accepted: true },
  ]);
  assert.deepEqual(route, { targets: ["home-vega", "dia-market"], stops: ["dia-market"], other: ["home-vega"] });
});

test("the city worker lets one resident turn back while the other continues", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 120_000,
}, async t => {
  const project = validateSociety(registryDocument("society/amsterdam"));
  const actor = "anneke-de-vries", other = "pieter-de-vries", home = "home-de-vries", to = "dam-square";
  const { input, error } = prepareSession({ ...project, liveSession: {
    ...project.liveSession, agents: [actor, other], ticks: 160, startMinute: 440,
  } });
  assert.ok(input, error);
  assert.equal(input.settings.steeredWalking, undefined);
  assert.equal(input.settings.flowDetail, "v1");
  const { receipts, ...route } = await follow(t, input, { actor, other, change: 89, end: 145, sendAfter: {
    79: [{ actor, to, act_id: "mind-walk-a", with: [other] }, { actor: other, to, act_id: "mind-walk-p", with: [actor] }],
    89: [{ actor, act_id: "mind-turn", to: home, replan: true }],
  } });
  assert.deepEqual(travelReceipts(receipts), [
    { actId: "mind-walk-a", accepted: true }, { actId: "mind-walk-p", accepted: true }, { actId: "mind-turn", accepted: true },
  ]);
  assert.deepEqual(route, { targets: [to, home], stops: [home], other: [home, "away", to] });
});
