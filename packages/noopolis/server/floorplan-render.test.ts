import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, type TestContext } from "vitest";
import { bodyRecorder, buildBehaviorTrace, evaluateBehaviorPack, parseBehaviorPack, renderScreenplay } from "@noopolis/model";
import { renderRunFloorplanSvg, writeRunFloorplan } from "./floorplan-render.ts";

const COGNITIVE_PACK_PATH = resolve(dirname(fileURLToPath(import.meta.url)), "../../registry/evals/cognitive-realism.eval.yaml");

async function makeRunDir(ctx: TestContext, events: Record<string, unknown>[]): Promise<string> {
  const runDir = await mkdtemp(join(tmpdir(), "noopolis-floorplan-test-"));
  ctx.onTestFinished(() => rm(runDir, { recursive: true, force: true }));
  await writeFile(join(runDir, "manifest.json"), JSON.stringify({ runId: "morning-cognitive-demo", simSecondsPerTick: 5 }));
  const rawDir = join(runDir, "organization/raw/noopolis");
  await mkdir(rawDir, { recursive: true });
  await writeFile(join(rawDir, "world.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
  return runDir;
}

const CLEAN_EVENTS: Record<string, unknown>[] = [
  { minute: 420, time: "07:00", tick: 0, kind: "arrive", agent: "mara", place: "home-mara-julian" },
  { minute: 420, time: "07:00", tick: 0, kind: "arrive", agent: "julian", place: "home-mara-julian" },
  { minute: 420, time: "07:00", tick: 0, kind: "arrive", agent: "lucia", place: "home-lucia" },
  { minute: 420, time: "07:00", tick: 0, kind: "arrive", agent: "elena", place: "same-post" },
  { minute: 421, time: "07:01", tick: 12, kind: "dream", agent: "mara", place: "home-mara-julian", mood: "wistful", remembered: true, archetypes: ["threshold"], dream: "Walking through a sunlit market carrying warm bread." },
  { minute: 425, time: "07:05", tick: 60, kind: "wake-up", agent: "mara", place: "home-mara-julian", reason: "alarm" },
  { minute: 426, time: "07:06", tick: 72, kind: "spot", agent: "mara", place: "home-mara-julian", spot: "kitchen" },
  { minute: 426, time: "07:06", tick: 73, kind: "wake", agent: "lucia", place: "home-lucia", text: "07:06. You are in Flat (home), at the kitchen." },
  { minute: 426, time: "07:06", tick: 74, kind: "verb", agent: "mara", place: "home-mara-julian", room: "kitchen", verb: "use", params: { item: "kettle" }, result: "You put the kettle on." },
  { minute: 427, time: "07:07", tick: 84, kind: "spot", agent: "julian", place: "home-mara-julian", spot: "kitchen" },
  { minute: 427, time: "07:07", tick: 85, kind: "wake", agent: "mara", place: "home-mara-julian", text: "07:07. You are in Flat (home), at the kitchen.\nPeople: Julián @julian (next to you)." },
  { minute: 427, time: "07:07", tick: 86, kind: "say", agent: "mara", line: "l1", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Morning love, kettle is almost ready for mate." },
  { minute: 427, time: "07:07", tick: 86, kind: "heard", agent: "julian", line: "l1", band: "clear", text: "Morning love, kettle is almost ready for mate." },
  { minute: 427, time: "07:07", tick: 88, kind: "wake", agent: "julian", place: "home-mara-julian", text: "07:07. You are in Flat (home), at the kitchen.\nPeople: Mara @mara (next to you)." },
  { minute: 427, time: "07:07", tick: 88, kind: "say", agent: "julian", line: "l2", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Thanks, I slept heavy last night and need tea." },
  { minute: 427, time: "07:07", tick: 88, kind: "heard", agent: "mara", line: "l2", band: "clear", text: "Thanks, I slept heavy last night and need tea." },
  { minute: 427, time: "07:07", tick: 90, kind: "say", agent: "mara", line: "l3", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Take your time, toast is still on the counter." },
  { minute: 427, time: "07:07", tick: 90, kind: "heard", agent: "julian", line: "l3", band: "clear", text: "Take your time, toast is still on the counter." },
  { minute: 427, time: "07:07", tick: 92, kind: "say", agent: "julian", line: "l4", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Sounds good, I will grab milk later at Día." },
  { minute: 427, time: "07:07", tick: 92, kind: "heard", agent: "mara", line: "l4", band: "clear", text: "Sounds good, I will grab milk later at Día." },
  { minute: 427, time: "07:07", tick: 94, kind: "say", agent: "mara", line: "l5", place: "home-mara-julian", room: "kitchen", volume: "normal", text: "Grab apples too if the produce looks fresh today." },
  { minute: 427, time: "07:07", tick: 94, kind: "heard", agent: "julian", line: "l5", band: "clear", text: "Grab apples too if the produce looks fresh today." },
  { minute: 428, time: "07:08", tick: 98, kind: "verb", agent: "julian", place: "home-mara-julian", room: "kitchen", verb: "wait", result: "You pause quietly." },
  { minute: 429, time: "07:09", tick: 110, kind: "spot", agent: "mara", place: "home-mara-julian", spot: "living room" },
  { minute: 430, time: "07:10", tick: 120, kind: "wake", agent: "elena", place: "same-post", text: "07:10. You are at SAME post." },
  { minute: 432, time: "07:12", tick: 144, kind: "encounter", agent: "lucia", with: "rosa", where: "stairs" },
  { minute: 432, time: "07:12", tick: 145, kind: "verb", agent: "lucia", verb: "say", params: { text: "Morning Rosa, cold outside!" }, result: "Said aloud." },
  { minute: 432, time: "07:12", tick: 145, kind: "say", agent: "lucia", line: "l6", place: "passing:stairs", room: "stairs", volume: "normal", text: "Morning Rosa, feels crisp out on the stairs today." },
  { minute: 432, time: "07:12", tick: 145, kind: "heard", agent: "rosa", line: "l6", band: "clear", text: "Morning Rosa, feels crisp out on the stairs today." },
  { minute: 436, time: "07:16", tick: 192, kind: "wake", agent: "julian", place: "home-mara-julian", text: "07:16. You are in Flat (home), at the kitchen." },
  { minute: 436, time: "07:16", tick: 193, kind: "wake", agent: "mara", place: "home-mara-julian", text: "07:16. You are in Flat (home), at the living room." },
  { minute: 438, time: "07:18", tick: 216, kind: "wake", agent: "elena", place: "same-post", text: "07:18. You are at SAME post." },
  { minute: 440, time: "07:20", tick: 240, kind: "arrive", agent: "lucia", place: "dia-market" },
  { minute: 440, time: "07:20", tick: 242, kind: "spot", agent: "lucia", place: "dia-market", spot: "aisle 1" },
  { minute: 440, time: "07:20", tick: 243, kind: "surprise", agent: "lucia", place: "dia-market", score: 0.72, category: "spatial", reasons: ["flour shelf empty in aisle 1"] },
  { minute: 440, time: "07:20", tick: 245, kind: "deliberation", agent: "lucia", place: "dia-market", mode: "s2", lens: "pragmatic", surprise: 0.72, thought: "Flour was moved again, check aisle 2 baking shelves before asking Nico." },
  { minute: 440, time: "07:20", tick: 246, kind: "deliberation", agent: "mara", place: "home-mara-julian", mode: "s1", lens: "habit", surprise: 0.1, thought: "Sip mate quietly." },
  { minute: 441, time: "07:21", tick: 252, kind: "spot", agent: "lucia", place: "dia-market", spot: "aisle 2" },
  { minute: 441, time: "07:21", tick: 253, kind: "belief_update", agent: "lucia", place: "dia-market", topic: "flour_location", belief: "Pureza flour is stocked in aisle 2 now." },
  { minute: 441, time: "07:21", tick: 254, kind: "plan_update", agent: "lucia", place: "dia-market", goal: "buy flour", steps: ["pick flour", "pay at checkout"] },
  { minute: 441, time: "07:21", tick: 255, kind: "interoception", agent: "mara", place: "home-mara-julian", driver: "warmth", text: "Warm mug eases morning chill." },
  { minute: 441, time: "07:21", tick: 256, kind: "pantry", agent: "mara", place: "home-mara-julian", action: "check", item: "milk" },
  { minute: 441, time: "07:21", tick: 257, kind: "pick", agent: "lucia", place: "dia-market", section: "aisle 2", item: "Pureza 0000 flour", price: 48 },
  { minute: 442, time: "07:22", tick: 264, kind: "spot", agent: "lucia", place: "dia-market", spot: "checkout" },
  { minute: 442, time: "07:22", tick: 266, kind: "bank", agent: "lucia", place: "dia-market", spot: "checkout", action: "pay basket debit", item: "Pureza 0000 flour", sum: 48 },
];

describe("2D floor plan & dynamics renderer", () => {
  it("renders architectural rooms, trajectories, talking arcs, cognitive badges, and accurate telemetry", async (ctx) => {
    const runDir = await makeRunDir(ctx, CLEAN_EVENTS);
    const { svg, summary } = await renderRunFloorplanSvg(runDir, { title: "Morning Cognitive Run" });

    expect(svg).toContain("<svg ");
    expect(svg).toContain('viewBox="0 0 1600 1050"');
    expect(svg).toContain("</svg>");
    for (const label of ["BEDROOM", "BATHROOM", "KITCHEN", "LIVING ROOM", "STAIRWELL / STREET", "Día supermarket", "PRODUCE", "DAIRY COLD CASE", "AISLE 1", "AISLE 2", "BAKERY", "CHECKOUT", "same-post"]) {
      expect(svg).toContain(label);
    }
    // Trajectories, green same-room arc, amber stair encounter arc, and all cognitive/bodily badges
    expect(svg).toContain('id="trajectories"');
    expect(svg).toContain('stroke="#22c55e"');
    expect(svg).toContain('stroke="#f59e0b"');
    expect(svg).not.toContain("! SOLO");
    for (const badge of [">Z<", ">S2<", ">!<", ">U<", ">$<"]) {
      expect(svg).toContain(badge);
    }

    expect(summary.title).toBe("Morning Cognitive Run");
    expect(summary.agentsActive).toBe(4);
    expect(summary.homes).toEqual(["home-mara-julian", "home-lucia"]);
    expect(summary.venues).toContain("dia-market");
    expect(summary.venues).toContain("same-post");
    expect(summary.roomMoves).toBe(12);
    expect(summary.speechLines).toBe(6);
    expect(summary.sameRoomArcs).toBe(1);
    expect(summary.encounterArcs).toBe(1);
    expect(summary.soloViolations).toBe(0);
    expect(summary.s1Deliberations).toBe(1);
    expect(summary.s2Deliberations).toBe(1);
    expect(summary.surpriseSpikes).toBe(1);
    expect(summary.remDreams).toBe(1);
    expect(summary.beliefRevisions).toBe(1);
    expect(summary.propUses).toBe(1);
    expect(summary.shopPicks).toBe(1);
    expect(summary.checkoutPayments).toBe(1);
    expect(summary.medianReplyLagSec).toBe(10);
  });

  it("highlights solo/cross-wall speech violations with red dashed arcs and writes SVG/PNG outputs cleanly", async (ctx) => {
    const soloEvents = [
      ...CLEAN_EVENTS,
      { minute: 445, time: "07:25", tick: 300, kind: "spot", agent: "mara", place: "home-mara-julian", spot: "bathroom" },
      { minute: 445, time: "07:25", tick: 301, kind: "wake", agent: "mara", place: "home-mara-julian", text: "07:25. You are in Flat (home), at the bathroom.\nPeople: Julián @julian (at bedroom, asleep)." },
      { minute: 445, time: "07:25", tick: 302, kind: "say", agent: "mara", line: "l-solo", place: "home-mara-julian", room: "bathroom", volume: "normal", text: "Talking across walls alone!" },
    ];
    const runDir = await makeRunDir(ctx, soloEvents);
    const outSvg = join(runDir, "artifacts/floorplan.svg");
    const outPng = join(runDir, "artifacts/floorplan.png");

    const written = await writeRunFloorplan(runDir, outSvg, outPng);
    expect(written.summary.soloViolations).toBe(1);
    const diskSvg = await readFile(written.svgPath, "utf8");
    expect(diskSvg).toContain('stroke="#ef4444"');
    expect(diskSvg).toContain('stroke-dasharray="7,4"');
    expect(diskSvg).toContain("! SOLO");
    if (written.pngPath) {
      const info = await stat(written.pngPath);
      expect(info.size).toBeGreaterThan(100);
    }
  });

  it("evaluates cognitive-realism.eval.yaml cleanly and catches spoken cognitive thought leaks", async () => {
    const pack = parseBehaviorPack(await readFile(COGNITIVE_PACK_PATH, "utf8"));
    expect(pack.id).toBe("cognitive-realism-v2");

    const cleanTrace = buildBehaviorTrace({ worldEvents: CLEAN_EVENTS, simSecondsPerTick: 5 });
    const cleanReport = evaluateBehaviorPack(pack, cleanTrace);
    // No failed gates, but the old recording predates decisions and body frames.
    expect(cleanReport).toMatchObject({ passed: false, score: null });
    expect(cleanReport.missingEvidence).toEqual(expect.arrayContaining(["decision outcomes", "body frames"]));
    expect(cleanReport.failedGates).toEqual([]);
    const screenplay = renderScreenplay(cleanTrace);
    expect(screenplay).toContain("(S2 private [pragmatic]: lucia");
    expect(screenplay).toContain("(surprise 0.72: lucia");
    expect(screenplay).toContain("(belief revised: lucia [flour_location]");

    const body = bodyRecorder();
    for (const tick of [0, 1]) body.ingest({ tick, agents: ["mara", "julian"].map(id => ({ id, place: "home", room: "kitchen" })) });
    const scene = { place: "home", room: "kitchen", minute: 432 };
    const clean = evaluateBehaviorPack(pack, { body: body.record, simSecondsPerTick: 1, durationSec: 2, worldEvents: [
      { ...scene, tick: 0, kind: "wake", agent: "mara", heardLines: [] },
      { ...scene, tick: 0, kind: "say", agent: "mara", line: "l1", text: "Hey, tea?", to: "julian" },
      { ...scene, tick: 0, kind: "heard", agent: "julian", line: "l1", band: "clear" },
      { ...scene, tick: 0, kind: "verb", agent: "mara", verb: "say", ok: true },
      { ...scene, tick: 0, kind: "decided", agent: "mara", outcome: "acted" },
      { ...scene, tick: 1, kind: "wake", agent: "julian", heardLines: ["l1"], text: "Mara said: “Hey, tea?”" },
      { ...scene, tick: 1, kind: "verb", agent: "julian", verb: "wait", ok: true },
      { ...scene, tick: 1, kind: "decided", agent: "julian", outcome: "wait" },
    ] });
    expect(clean.missingEvidence).toEqual([]);
    expect(clean.passed).toBe(true);
    const leakyEvents = [
      ...CLEAN_EVENTS,
      { minute: 443, time: "07:23", tick: 270, kind: "say", agent: "lucia", line: "l-leak", place: "dia-market", room: "checkout", volume: "normal", text: "My System 2 prediction error triggered a belief update." },
      { minute: 443, time: "07:23", tick: 270, kind: "heard", agent: "mara", line: "l-leak", band: "clear", text: "My System 2 prediction error triggered a belief update." },
    ];
    const leakyReport = evaluateBehaviorPack(pack, { worldEvents: leakyEvents, simSecondsPerTick: 5 });
    expect(leakyReport.passed).toBe(false);
    expect(leakyReport.failedGates).toContain("no-thought-leak");
  });
});
