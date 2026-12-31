// The offline worker must use the selected runtime too. Opening a session with its city counterpart can silently
// discard companions or an amended destination even though the actor and both places exist.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { launchChrome } from "../../../scripts/chrome-driver.ts";
import { registryDocument } from "../catalog/index.ts";
import { prepareSession, travelReceipts, worldWorkerSource, type LiveFrame, type WorkerCommand } from "../live/index.ts";

test("the worker changes destination on the stairs and never moves an idle invitee", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 45000,
}, async t => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  const { input, error } = prepareSession({ ...project, liveSession: {
    ...project.liveSession, agents: ["tomas", "lucia"], ticks: 300, startMinute: 560, simSecondsPerTick: 1,
  } });
  assert.ok(input, error);
  assert.equal(input.settings.steeredWalking, true);
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ offline: true });
  const observed = await page.evaluate(({ input, source }) => {
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const worker = new Worker(url);
    const send = (command: WorkerCommand) => worker.postMessage(command);
    const receipts: unknown[] = [];
    const stops = new Set<string>(), lucia = new Set<string>(), targets: (string | undefined)[] = [];
    return new Promise<{ receipts: unknown[]; stops: string[]; lucia: string[]; targets: (string | undefined)[] }>((resolve, reject) => {
      worker.onerror = event => reject(Error(event.message));
      worker.onmessage = ({ data }: MessageEvent<{ type: string; frame: LiveFrame; actResults: unknown[]; message?: string }>) => {
        if (data.type !== "frame") return reject(Error(data.message ?? data.type));
        const { agents, tick } = data.frame, actor = agents.find(person => person.id === "tomas");
        lucia.add(agents.find(person => person.id === "lucia")?.place ?? "away");
        receipts.push(...data.actResults);
        if (tick === 4) send({ type: "act", acts: [{ actor: "tomas", act_id: "mind-tomas-4", to: "absent-place" }] });
        if (tick === 10) send({ type: "act", acts: [{ actor: "tomas", act_id: "visit", to: "home-vega" }] });
        if (tick === 49 || tick === 50) targets.push(actor?.to);
        if (tick === 49) send({ type: "act", acts: [
          { actor: "tomas", act_id: "mind-tomas-49", to: "dia-market", replan: true, with: ["lucia"] },
        ] });
        if (tick >= 50 && actor?.place) stops.add(actor.place);
        if (tick >= 270) return resolve({ receipts, stops: [...stops], lucia: [...lucia], targets });
        send({ type: "step" });
      };
      send({ type: "open", input });
    }).finally(() => { worker.terminate(); URL.revokeObjectURL(url); });
  }, { input, source: worldWorkerSource(input.settings) });
  const { receipts, ...route } = observed;
  assert.deepEqual(travelReceipts(receipts), [
    { actId: "mind-tomas-4", accepted: false, code: "unknown_place" },
    { actId: "mind-tomas-49", accepted: true },
  ]);
  assert.deepEqual(route, { targets: ["home-vega", "dia-market"], stops: ["dia-market"], lucia: ["home-vega"] });
});
