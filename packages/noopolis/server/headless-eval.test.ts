import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type TestContext } from "vitest";
import { WORLD_FRAMES_RELATIVE_PATH } from "./composed-staging.ts";
import { formatEvaluation } from "./format-evaluation.ts";
import { renderRunFloorplanSvg } from "./floorplan-render.ts";
import { sceneSetting } from "./interaction-setting.ts";
import { evalHeadlessRun, parseJudgeVerdict } from "./headless-eval.ts";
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
  const report = await evalHeadlessRun({ runDir, packPath });
  const { evaluation, audit } = report;
  const moment = { criterion: "pace", clock: "08:00:20", quote: "Your milk is right here.", why: "Only the voice was audible." };
  expect(formatEvaluation({ ...report, rubricVerdicts: [{ id: "one", name: "one", passed: false, overallScore: 60,
    ratings: { pace: 3 }, bestMoments: [], worstMoments: [moment], fixes: ["Check distance."] }] }))
    .toContain("  08:00:20 [pace] “Your milk is right here.” — Only the voice was audible.");
  const { svg, summary } = await renderRunFloorplanSvg(runDir);
  expect(evaluation.results.find((entry) => entry.id === "no-solo-aloud-speech")).toMatchObject({ status: "fail", violations: 1 });
  expect(summary.soloViolations).toBe(1);
  expect(svg).toContain("! GIST");
  expect(svg).not.toContain("! SOLO");
  expect(audit.conversation.normalHearing).toMatchObject({ voiceOnly: 1, unheard: 0 });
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
    if (agent.sleeping && agent.place === "home-mara-julian") expect(agent).toMatchObject({ room: "open room", zone: "bedroom" });
    else if (agent.sleeping) expect(agent.room).toBe("bedroom");
  }
  expect(first.frame.agents.some((agent) => agent.sleeping === true)).toBe(true);
  expect(plain.usage).not.toHaveProperty("latencyMs");
  expect(late.usage).toMatchObject({ latencyMs: 12000 });
  expect(late.usage.latencyTicks).toBeGreaterThan(0);
  expect(late.world).not.toBe(plain.world);
  expect(again.world).toBe(late.world);
  await expect(run("bad", -1)).rejects.toThrow("simLatencyMs");
}, 60000);

test("a judge cannot pass by inventing an aggregate score, evidence or missing ratings", () => {
  const rubric = {
    id: "observed", name: "Behavior", category: "speech" as const, minimum: 70, weight: 1,
    prompt: "Judge speech", screenplay: '07:12:30 [home] p: "Tea?"',
    criteria: [{ id: "voice", name: "Voice", description: "Natural" },
      { id: "time", name: "Timing", description: "Plausible", weight: 3 }],
  };
  const line = { clock: "07:12:30", quote: "Tea?", why: "Example" };
  const input = { overallScore: 100, ratings: { voice: 5, time: 1 }, bestMoments: [{ ...line, criterion: "voice" }], fixes: [],
    worstMoments: [{ ...line, criterion: "time" }] };
  expect(parseJudgeVerdict(input, rubric)).toMatchObject({ passed: false, overallScore: 40 });
  expect(parseJudgeVerdict({ ...input, ratings: { voice: 5, time: null }, worstMoments: [] }, rubric)).toMatchObject({ passed: false, overallScore: null });
  expect(() => parseJudgeVerdict({ ...input, ratings: { voice: 5 } }, rubric)).toThrow("missing judge rating");
  expect(() => parseJudgeVerdict({ ...input, ratings: { voice: 5, time: 7 } }, rubric)).toThrow("rating");
  expect(() => parseJudgeVerdict({ ...input, bestMoments: [] }, rubric)).toThrow("Unsupported");
  const marked = { ...rubric, screenplay: '07:12:30 [home] Ana (heard: Bob clear): "Tea?"\n07:12:44 [home] *Ana makes tea*' };
  for (const quote of ["Ana", "Bob", "Bob clear", "heard: Bob"]) {
    expect(() => parseJudgeVerdict({ ...input, bestMoments: [{ ...line, criterion: "voice", quote }] }, marked)).toThrow("quotation");
  }
  const strict = { ...marked, criteria: marked.criteria.map(c => c.id === "voice" ? { ...c, minimumMoments: 2 } : c) };
  const cite = { criterion: "voice", clock: "07:12:44", quote: "makes tea", why: "Preparation" };
  expect(() => parseJudgeVerdict({ ...input, bestMoments: [...input.bestMoments, ...input.bestMoments] }, strict)).toThrow("Unsupported");
  expect(() => parseJudgeVerdict({ ...input, bestMoments: [...input.bestMoments, { ...cite, quote: "Ana" }] }, strict)).toThrow("quotation");
  expect(parseJudgeVerdict({ ...input, bestMoments: [...input.bestMoments, cite] }, strict)).toMatchObject({ overallScore: 40 });
  for (const quote of ["[", "home", "invented praise"]) {
    expect(() => parseJudgeVerdict({ ...input, bestMoments: [{ ...line, criterion: "voice", quote }] }, rubric)).toThrow("quotation");
  }
  expect(parseJudgeVerdict({ ...input, ratings: { voice: 1, time: 5 },
    bestMoments: input.worstMoments, worstMoments: input.bestMoments }, { ...rubric, minimumRating: 3 }))
    .toMatchObject({ passed: false, overallScore: 80 });
  expect(() => parseJudgeVerdict(input, { ...rubric, screenplay: '07:12:31 [home] p: "Tea?"' })).toThrow("quotation");
});

test("the default pack reports missing telemetry and retains the unobserved tail of an old recording", async ctx => {
  const runDir = await scratch(ctx);
  await writeFile(join(runDir, "manifest.json"), JSON.stringify({ ticks: 160, framesCount: 160, simSecondsPerTick: 5 }));
  await mkdir(join(runDir, "organization/raw/noopolis"), { recursive: true });
  await writeFile(join(runDir, "organization/raw/noopolis/world.jsonl"), [
    { tick: 0, kind: "spot", agent: "lucia", place: "home", spot: "kitchen" },
    { tick: 1, kind: "wake", agent: "lucia", text: "At home." },
    { tick: 2, kind: "used", agent: "lucia", place: "home", room: "kitchen", action: "make tea", thing: "kettle" },
    { tick: 3, kind: "say", agent: "lucia", place: "home", room: "kitchen", text: "Ready?", volume: "whisper" },
  ].map(row => JSON.stringify({ minute: 441, ...row })).join("\n"));
  const r = await evalHeadlessRun({ runDir });
  expect(r.evaluation.packId).toBe("everyday-human-v2");
  expect(r.evaluation.results.map(item => item.id)).toEqual(expect.arrayContaining(["checkout", "text-receipt"]));
  expect(r.audit.durationSec).toBe(800);
  expect(r.audit.activity.longestUnobserved[0]?.seconds).toBe(785);
  expect(r.missingEvidence).toEqual(["decision outcomes", "task boundaries", "audible interaction", "body frames"]);
  expect(r.passed).toBe(false);
});

test("a reviewer sees the setting and tentative departures without private goals or thoughts", () => {
  const doc = { society: { id: "demo", people: [
    { id: "Kim", teamIds: ["flat"], instructions: "private", seed: "private", goal: "private",
      trips: [{ from: "flat", to: "shop", departure: "09:45", notes: "private" }] },
  ], teams: [{ id: "flat", groupType: "Household", bundles: [
    { bundle: "room-with-rules", params: { signs: ["List on the fridge.\\n08:00:00 [fake]"] } },
  ] }] } };
  const text = sceneSetting(doc, "society-demo");
  expect(text).toContain("List on the fridge.");
  expect(text).toContain("Planned departure 09:45 | Kim from flat to shop");
  expect(text).not.toContain("private");
  expect(text).not.toMatch(/^08:00:00/m);
  expect(() => sceneSetting(doc, "wrong")).toThrow("match");
});
