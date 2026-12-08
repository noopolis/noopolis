import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { createMindBarrier, type MindAction, type MindWake } from "./mind-barrier.ts";
import { createMindRunConfig } from "./mind-run-config.ts";
import { replayMindRun, sealMindRun, type MindProvenance } from "./mind-provenance.ts";
import { createSocietyMind } from "./mind-worker.ts";

const spawnfileSource = [
  process.env.SPAWNFILE_SRC,
  "/Users/apresmoi/.t3/worktrees/spawnfile-mind",
  path.resolve(import.meta.dirname, "../../../../../../spawnfile"),
].find((dir): dir is string => Boolean(dir) && existsSync(path.join(dir, "src/browser/index.ts")));

const KEY = "sk-test-secret-do-not-log";

async function society() {
  if (!spawnfileSource) throw Error("Spawnfile browser source is not available.");
  const browser = await import(pathToFileURL(path.join(spawnfileSource, "src/browser/index.ts")).href) as {
    createBrowserOrganization: (files: Record<string, string>, options: { seed: string }) => {
      step: (tick: number, observed?: Record<string, number>) => { actions: unknown[]; messages: unknown[]; wakes: MindWake[] };
      resolve: (id: string, actions: readonly MindAction[], tick: number) => { actions: unknown[]; messages: unknown[]; wakes: MindWake[] };
      read: (account: string) => { status: string; messages: { from: string; text: string }[] };
    };
  };
  const helper = await import(pathToFileURL(path.join(spawnfileSource, "src/browser/pilot.test-helper.ts")).href) as {
    pilotFiles: (decisions: unknown[]) => Record<string, string>;
  };
  const organization = browser.createBrowserOrganization(helper.pilotFiles([
    { type: "mind", agent: "mara", id: "mara-speak", tick: 0 },
    { agent: "ivy", choices: [{ action: { type: "wait" }, weight: 1 }], id: "ivy-holds", tick: 0 },
    { type: "mind", agent: "kit", id: "kit-act", tick: 1, when: { message: { network: "local", room: "floor", from: "mara" } } },
  ]), { seed: "evening" });
  const frames: unknown[][] = [];
  const world = { step(actions: unknown[]) { frames.push(actions); return { tick: frames.length }; } };
  return { organization, barrier: createMindBarrier(organization, world), frames };
}

function fakeStream(wake: MindWake, inbox: readonly { from: string; text: string }[]): { actions: MindAction[]; prompt: string; tokens: { input: number; output: number }; tool_calls: string[] } {
  if (wake.agent === "mara") {
    return {
      actions: [{ type: "say", network: "local", room: "floor", text: "Please print the evening edition." }],
      prompt: "wake mara", tokens: { input: 12, output: 8 }, tool_calls: ["moltnet_send"],
    };
  }
  const heard = inbox.some((message) => message.from === "mara");
  return {
    actions: heard ? [{ type: "set", variable: "printed", value: 1 }] : [{ type: "wait" }],
    prompt: `wake kit heard=${heard}`, tokens: { input: 20, output: 6 }, tool_calls: heard ? ["world_act"] : ["wait"],
  };
}

describe("mind society", () => {
  it("runs three agents, holds the clock, and replays without a model", async () => {
    expect(spawnfileSource, "set SPAWNFILE_SRC to the spawnfile worktree").toBeTruthy();
    const { organization, barrier, frames } = await society();
    const config = createMindRunConfig("fake-model");
    config.setKey(KEY);
    expect(JSON.stringify(config.snapshot())).not.toContain(KEY);
    const mind = createSocietyMind({ model: config.snapshot().model, complete: (wake, inbox, key) => {
      expect(key).toBe(KEY);
      return fakeStream(wake, inbox);
    } });
    mind.setKey(config.keyForWorker());
    const provenances: MindProvenance[] = [];
    let modelCalls = 0;

    const first = barrier.step();
    expect(first.holding).toBe(true);
    expect(first.tick).toBe(0);
    expect(frames).toHaveLength(0);
    expect(first.wakes.map((wake) => wake.agent)).toEqual(["mara"]);
    const mara = await mind.wake(first.wakes[0] as MindWake, []);
    modelCalls += 1;
    provenances.push(mara.provenance);
    const spoken = barrier.settle(mara.provenance.decision_id, mara.actions);
    expect(spoken.holding).toBe(false);
    expect(barrier.tick).toBe(1);
    expect(frames).toHaveLength(1);

    const inbox = organization.read("kit");
    expect(inbox.status).toBe("ok");
    expect(inbox.messages.map((message) => message.text)).toContain("Please print the evening edition.");
    const second = barrier.step();
    expect(second.holding).toBe(true);
    expect(barrier.tick).toBe(1);
    expect(frames).toHaveLength(1);
    const kit = await mind.wake(second.wakes[0] as MindWake, inbox.messages);
    modelCalls += 1;
    provenances.push(kit.provenance);
    const acted = barrier.settle(kit.provenance.decision_id, kit.actions);
    expect(acted.holding).toBe(false);
    expect(frames[1]).toMatchObject([{ actor: "kit", variable: "printed", value: 1 }]);
    expect(kit.provenance.tool_calls).toEqual(["world_act"]);

    const record = sealMindRun("fake-model", [
      { actions: frames[0] ?? [], minds: [provenances[0] as MindProvenance] },
      { actions: frames[1] ?? [], minds: [provenances[1] as MindProvenance] },
    ]);
    expect(JSON.stringify(record)).not.toContain(KEY);
    expect(mind.transcript()).not.toContain(KEY);
    expect(record.recomputable).toBe(false);
    const replayed: unknown[][] = [];
    let replayModels = 0;
    replayMindRun(record, (actions) => replayed.push(actions));
    expect(replayModels).toBe(0);
    expect(replayed).toEqual(frames);
    expect(modelCalls).toBe(2);
  });

  it.skipIf(process.env.NOOPOLIS_LIVE_MIND !== "1")("live smoke with the user's key", () => {
    throw Error("Opt-in only. This test must not run unless NOOPOLIS_LIVE_MIND=1.");
  });
});
