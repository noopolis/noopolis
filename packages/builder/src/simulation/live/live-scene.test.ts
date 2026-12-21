import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { compileBrowserSession, compileProject, readDesign, type Society } from "@noopolis/model";
import { liveSessionFiles } from "./live-design.ts";
import { sessionInput } from "./live-input.ts";
import { engineModule } from "./live-engine.ts";
import type { LiveSession, SessionInput } from "./live-types.ts";

const design = readFileSync(new URL("../../../../../skills/noopolis-simulation/references/supermarket.noopolis.json", import.meta.url), "utf8");
const { createSession } = await import(/* @vite-ignore */ "data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64")) as {
  createSession(input: SessionInput): LiveSession;
};

function play(project: Society, inputTape?: unknown[]) {
  const ui = sessionInput(compileBrowserSession(project, liveSessionFiles));
  const compiled = sessionInput(compileProject(project, liveSessionFiles));
  expect(ui.world).toBe(compiled.world);
  expect(ui.worldFiles).toEqual(compiled.worldFiles);
  expect(ui.world).not.toMatch(/^dynamics:/m);
  const session = createSession({ ...ui, ...(inputTape && { inputTape }) });
  const steps = Array.from({ length: ui.settings.ticks }, () => session.step());
  const files = Object.fromEntries((session.sceneRecord?.() ?? []).map(f => [f.path, f.chunks.join("")]));
  const receipt = JSON.parse(files["receipt.json"] ?? "") as { hashes: Record<string, string>; probes: { probeId: string; passed: boolean; evidence: string[] }[] };
  for (const [path, hash] of Object.entries(receipt.hashes))
    expect(createHash("sha256").update(files[path] ?? "").digest("hex"), path).toBe(hash);
  return { steps, files, receipt, tape: JSON.parse(files["world-input/inputs.json"] ?? "") as { tick: number }[] };
}

test("all seven samples, FIFO, balances, native probe evidence and exact tape replay", () => {
  const project = readDesign(design);
  const { steps, files, receipt, tape } = play(project);
  expect(steps.map(({ frame, sample }) => {
    const { door, line, bread, sold, stockouts, van } = frame.scene?.counts ?? {};
    expect(frame.scene?.minute).toBe(538 + sample.tick);
    expect(door).toBe(Number(sold) + Number(line));
    expect(Number(bread) + Number(sold)).toBe(4 + Number(van));
    expect(frame.scene?.queues[0]?.departed).toBe(sold);
    expect(frame.agents.map(a => a.id).sort()).toEqual(["ana", "ben"]);
    return [sample.variables.scene_quota_door, line, bread, sold, stockouts];
  })).toEqual([[3,1,2,2,0],[3,2,0,4,1],[1,3,0,4,1],[1,4,0,4,1],[1,3,6,6,1],[1,2,4,8,1],[0,0,2,10,1]]);
  expect(tape).toHaveLength(18);
  expect(readDesign(files["noopolis.json"])).toEqual(project);
  expect(receipt.probes.map(p => [p.probeId, p.passed, p.evidence])).toEqual([
    ["scene_empty", true, ["sample:1", "sample:2", "sample:3"]], ["scene_rush", true, ["sample:3"]], ["scene_served", true, ["sample:6"]],
  ]);
  expect(play(project, tape).files).toEqual(files);
  expect(() => play(project, [{ ...tape[0], tick: 2 }, ...tape.slice(1)])).toThrow(/altered input/);
  expect(() => play(project, tape.slice(1))).toThrow(/missing/);
});

test("without delivery the line reaches six and the last probe fails", () => {
  const project = readDesign(design);
  delete project.dynamics?.sources.van;
  const { steps, receipt } = play(project);
  expect(steps.at(-1)?.frame.scene?.counts).toMatchObject({ line: 6, bread: 0, stockouts: 1, sold: 4 });
  expect(receipt.probes.find(p => p.probeId === "scene_served")).toMatchObject({ passed: false, evidence: ["sample:6"] });
});

test("credit persists across midnight and five-minute ticks, and moves are staged", () => {
  const project = readDesign(design);
  project.liveSession = { ticks: 6, startMinute: 1430, date: "2026-12-11", simSecondsPerTick: 300 };
  project.dynamics = {
    sources: { door: { people: "line", perHour: { "00:00": 20 } }, van: { items: "bread", every: "10m", batch: { uniform: [1, 3] } } },
    queues: { line: { at: "grocer" }, next: { at: "grocer" } }, stocks: { bread: 0 }, probes: {},
    rules: [{ when: "tick", then: { from: "line", to: "next" } }, { when: "tick", then: { from: "next", to: "exit" } }],
  };
  const { steps, tape, files } = play(project);
  expect(steps.map(s => s.frame.scene?.counts.next)).toEqual([1, 2, 2, 1, 2, 2]);
  expect(play(project, tape).files).toEqual(files);
});

test("aligned hours, weekday factors and hyphenated counters round-trip over midnight", () => {
  const project = readDesign(design);
  project.liveSession = { ticks: 5, startMinute: 1438, date: "2026-12-11", simSecondsPerTick: 60 };
  project.dynamics = {
    sources: { "side-door": { people: "bread-line", perHour: { "00:00": 60 }, days: { sat: 2 } } },
    queues: { "bread-line": { at: "grocer", open: ["23:59", "00:02"] } }, stocks: {}, probes: {}, rules: [],
  };
  const { steps } = play(project);
  expect(steps.map(s => s.frame.scene?.counts["bread-line"])).toEqual([0, 1, 3, 5, 0]);
  expect(steps.map(s => s.frame.scene?.counts["side-door"])).toEqual([1, 2, 4, 6, 8]);
});
