import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type TestContext } from "vitest";
import { WORLD_FRAMES_RELATIVE_PATH } from "./composed-staging.ts";
import { renderRunFloorplanSvg } from "./floorplan-render.ts";
import { evalHeadlessRun } from "./headless-eval.ts";
import { runHeadlessSociety } from "./headless-run.ts";

const packPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../registry/evals/cognitive-realism.eval.yaml");

async function scratch(ctx: TestContext): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "noopolis-eval-"));
  ctx.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("the eval and the floor plan agree on solo speech and on who starts in bed", async (ctx) => {
  const runDir = await scratch(ctx);
  await writeFile(join(runDir, "manifest.json"), JSON.stringify({ runId: "solo", simSecondsPerTick: 5 }));
  await mkdir(join(runDir, "organization/raw/noopolis"), { recursive: true });
  await writeFile(join(runDir, "organization/raw/noopolis/world.jsonl"), [
    { kind: "arrive", agent: "nico", place: "dia-market" }, { kind: "arrive", agent: "julian", place: "home-mara" }, { kind: "arrive", agent: "alma", place: "home-vega" },
    { kind: "sleep", agent: "julian", place: "home-mara", room: "bedroom" },
    { tick: 3, kind: "wake", agent: "nico", text: "08:00. You are in Día (grocery), at the checkout.\nPeople: Lucía @lucia (next to you)." },
    { tick: 4, kind: "say", agent: "nico", line: "l1", place: "dia-market", room: "checkout", text: "Your milk is right here." },
    { tick: 4, kind: "heard", agent: "lucia", line: "l1", band: "gist", text: "..." },
  ].map((row) => JSON.stringify({ minute: 480, tick: 0, ...row })).join("\n"));
  const { evaluation } = await evalHeadlessRun({ runDir, packPath });
  const { svg, summary } = await renderRunFloorplanSvg(runDir);
  expect(evaluation.results.find((entry) => entry.id === "no-solo-aloud-speech")).toMatchObject({ status: "fail", violations: 1 });
  expect(summary.soloViolations).toBe(1);
  expect(evaluation.coverage.checkedRules).toBeLessThan(evaluation.coverage.totalRules);
  expect(evaluation.coverage.noEvidence).toContain("shop-fog-of-war-pick");
  expect(svg).toContain("(home-mara/bedroom)");
  expect(svg).toContain("(home-vega/bedroom)");
  expect(svg).not.toContain("/living room)");
});

test("frames record each body's room, sleep and activity from tick 0, and simulated latency holds minds back reproducibly", async (ctx) => {
  const root = await scratch(ctx);
  const run = async (name: string, simLatencyMs?: number) => {
    const { outDir, usage } = await runHeadlessSociety({
      target: "society/scene-covid-couple", llmAgents: ["all"], model: { kind: "test" }, ticks: 40, simSecondsPerTick: 5, startMinute: 432,
      seed: "frames", outDir: join(root, name), ...(simLatencyMs !== undefined && { simLatencyMs }),
    });
    const read = (file: string) => readFile(join(outDir, file), "utf8");
    return { usage, frames: await read(WORLD_FRAMES_RELATIVE_PATH), world: await read("organization/raw/noopolis/world.jsonl") };
  };
  const plain = await run("plain"), late = await run("late", 12000), again = await run("again", 12000);
  const first = JSON.parse(plain.frames.split("\n")[0] ?? "") as { frame: { agents: Record<string, unknown>[] } };
  expect(first.frame.agents.length).toBeGreaterThan(0);
  for (const agent of first.frame.agents) {
    expect(Object.keys(agent)).toEqual(expect.arrayContaining(["room", "sleeping", "activity"]));
    if (agent.sleeping) expect(agent.room).toBe("bedroom");
  }
  expect(first.frame.agents.some((agent) => agent.sleeping === true)).toBe(true);
  expect(plain.usage).not.toHaveProperty("latencyMs");
  expect(late.usage).toMatchObject({ latencyMs: 12000 });
  expect(late.usage.latencyTicks).toBeGreaterThan(0);
  expect(late.world).not.toBe(plain.world);
  expect(again.world).toBe(late.world);
  await expect(run("bad", -1)).rejects.toThrow("simLatencyMs");
}, 60000);
