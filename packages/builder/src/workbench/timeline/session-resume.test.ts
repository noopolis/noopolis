import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { engineModule, prepareSession, sessionKey, type LiveSession, type SessionInput } from "../../simulation/live/index.ts";
import type { RecordedTick } from "./live-replay.ts";
import { TimelineHistory } from "./timeline-history.ts";
import { checkpointFrame, checkpointSource, designStamp, editLeg, resolveSessionInput, resumeWorld, savedCrowdStart, type SavedSessionInput, type SessionCheckpoint } from "./session-resume.ts";

interface Engine { createSession(input: SessionInput): LiveSession }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

test("resume replays commands once and exposes only the settled tick", () => {
  const commands: unknown[] = [], shown: number[] = [];
  const worker: Pick<Worker, "onmessage" | "postMessage"> = { onmessage: null, postMessage: (command) => commands.push(command) };
  const emit = (data: unknown) => worker.onmessage?.call(worker as Worker, new MessageEvent("message", { data }));
  const acts = [{ actor: "stefan", act_id: "one", to: "cafe" }];
  resumeWorld(worker, { tick: 12, edits: [{ at: 2, acts }, { at: 5, until: 10 }] }, e => shown.push(e.data.frame.tick), assert.fail);
  for (const tick of [0, 2, 5]) emit({ type: "frame", frame: { tick } });
  emit({ type: "seek-progress", tick: 8 });
  for (const tick of [10, 12]) emit({ type: "frame", frame: { tick } });
  assert.deepEqual(commands, [
    { type: "seek", tick: 2, fidelity: "full" }, { type: "act", acts },
    { type: "seek", tick: 5, fidelity: "full" }, { type: "seek", tick: 10, fidelity: "coarse" },
    { type: "seek", tick: 12, fidelity: "full" },
  ]);
  assert.deepEqual(shown, [12]);
  commands.length = 0;
  resumeWorld(worker, { tick: 0, edits: [] }, e => shown.push(e.data.frame.tick), assert.fail);
  emit({ type: "frame", frame: { tick: 0 } });
  assert.deepEqual(commands, []);
  assert.deepEqual(shown, [12, 0]);
});

test("only a saved observation from the same world and recording can preview a resumed run", async () => {
  const saved = { source: "world-a", recording: "session-a", tick: 12 };
  const frame: RecordedTick = { recording: "session-a", frame: { tick: 12, loop: 0, agents: [] },
    simTime: 180, localMinute: 483, events: [], messages: [], actResults: [] };
  const shown: number[] = [];
  const preview = (source: string, row: RecordedTick) => checkpointFrame(saved, Promise.resolve(source), async () => row, data => shown.push(data.frame.tick));
  assert.equal(await preview("world-b", frame), null);
  assert.equal(await preview("world-a", { ...frame, recording: "session-b" }), null);
  assert.equal(await preview("world-a", { ...frame, frame: { ...frame.frame, tick: 13 } }), null);
  assert.equal(await preview("world-a", { ...frame, frame: { ...frame.frame, tick: 11 } }), null);
  assert.equal(await preview("world-a", frame), frame);
  assert.deepEqual(shown, [12]);
});

test("a saved session opens with its crowd where it came in, and one saved before that keeps its project's start", () => {
  assert.deepEqual(savedCrowdStart({ tick: 900, crowdFrom: 48 }), { from: 48 });
  assert.deepEqual(savedCrowdStart({ tick: 20, crowdLater: true }), { from: 20 }, "closed before its crowd was in");
  assert.deepEqual(savedCrowdStart({ tick: 900 }), { from: 0 }, "a record from before crowds came in late");
});

test("a leg stops for a road the visitor closed, and does an earlier day's at once", () => {
  const road = { id: "bridge", closed: true }, seek = (tick: number) => ({ type: "seek", tick, fidelity: "full" });
  assert.deepEqual(editLeg([{ at: 7, road }], 0, 0, 30), { done: 0, send: [seek(7)] });
  assert.deepEqual(editLeg([{ at: 7, road }], 0, 7, 30), { done: 1, send: [{ type: "road", ...road }, seek(30)] });
  assert.deepEqual(editLeg([{ at: 7, road }], 0, 0, 130, 100), { done: 1, send: [{ type: "road", ...road }, seek(130)] });
  assert.deepEqual(editLeg([{ at: 40, road }], 0, 7, 30), { done: 0, send: [seek(30)] }, "not before its tick");
});

test("an old Amsterdam saved session reopens with its recorded opening when a newer build changes compiled output", { timeout: 180_000 }, async () => {
  const project = validateSociety(amsterdamSociety());
  const current = prepareSession(project);
  assert.ok(current.input && current.key, "current build compiles Amsterdam");

  // Simulate a saved Amsterdam run from the build before opening-day cohort placement changed.
  const priorWorld = current.input.world.replace("    start: opening", "    start: home");
  assert.notEqual(priorWorld, current.input.world, "Amsterdam opening cohort placement exists to differ across builds");
  const priorInput = { ...current.input, world: priorWorld };
  const priorKey = sessionKey(priorInput);
  const [priorSource, currentSource, design] = await Promise.all([
    checkpointSource(priorKey),
    checkpointSource(current.key),
    designStamp(project),
  ]);
  assert.ok(priorSource && currentSource && design);
  assert.notEqual(priorSource, currentSource, "compiler change alters the session source stamp");

  const priorStep = createSession(priorInput).step();
  const currentStep = createSession(current.input).step();
  assert.notDeepEqual(currentStep.frame, priorStep.frame, "recompiling on the new build changes tick 0");

  const recorded: RecordedTick = {
    recording: "prior-build-run",
    frame: priorStep.frame,
    simTime: 0,
    localMinute: priorInput.settings.startMinute,
    events: priorStep.events,
    messages: [],
    actResults: [],
  };
  const saved: SessionCheckpoint = {
    source: priorSource,
    recording: "prior-build-run",
    tick: priorStep.frame.tick,
    edits: [],
    loop: priorStep.frame.loop,
    log: [],
    laws: [],
    timeline: new TimelineHistory().snapshot(),
  };
  const savedInput: SavedSessionInput = { source: priorSource, design, key: priorKey, input: priorInput };

  // Without reusing the saved session input, the new build rejects the recorded opening frame.
  assert.equal(await checkpointFrame(saved, Promise.resolve(currentSource), async () => recorded, () => {}), null);

  // With the repair, reopening the unchanged project reuses its recorded input and restores the exact tick 0 opening.
  let compiled = 0;
  const resumed = await resolveSessionInput(project, saved, async () => savedInput, async () => { compiled++; return current; });
  assert.equal(compiled, 0);
  assert.equal(resumed.key, priorKey);
  const previewed: number[] = [];
  const row = await checkpointFrame(saved, checkpointSource(resumed.key), async () => recorded, (reply) => previewed.push(reply.frame.tick));
  assert.equal(row, recorded);
  assert.deepEqual(previewed, [priorStep.frame.tick]);
  assert.deepEqual(createSession(resumed.input!).step().frame, priorStep.frame);

  // Transient civic-day markers do not invalidate a saved design, while real project edits and crowdLater recompile.
  const sameDayDesign = await designStamp({ ...project, liveSession: { ...project.liveSession, civicDay: 2 } as typeof project.liveSession });
  assert.equal(sameDayDesign, design);
  const edited = { ...project, name: "Amsterdam Edited" };
  const afterEdit = await resolveSessionInput(edited, saved, async () => savedInput, async () => { compiled++; return current; });
  assert.equal(compiled, 1);
  assert.equal(afterEdit, current);
  const afterCrowdLater = await resolveSessionInput(project, { ...saved, crowdLater: true }, async () => savedInput, async () => { compiled++; return current; });
  assert.equal(compiled, 2);
  assert.equal(afterCrowdLater, current);
});
