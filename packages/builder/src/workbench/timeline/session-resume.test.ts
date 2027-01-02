import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { amsterdamSociety } from "../../simulation/cities/index.ts";
import { engineModule, prepareLoadedSession, prepareSession, type LiveSession, type SessionInput } from "../../simulation/live/index.ts";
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
  const rows = new Map([11, 12].map((tick) => [tick, { ...frame, frame: { ...frame.frame, tick } }]));
  const back = await checkpointFrame(saved, Promise.resolve("world-a"), async (tick) => rows.get(tick) ?? null, () => {});
  assert.equal(back?.before?.tick, 11, "the step before tells who walks ahead of whom");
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

test("a legacy Amsterdam save with no stored session input reopens with its recorded tick 0 and tick 2 crowd", { timeout: 180_000 }, async () => {
  const hash16 = (value: unknown): string => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
  const project = validateSociety(amsterdamSociety());
  const current = prepareSession(project);
  assert.ok(current.input && current.key, "current build compiles Amsterdam");

  // Real pre-PR-177 (c722172a6) Amsterdam save: only the checkpoint source stamp and recorded ticks exist on disk,
  // with NO [project, "input"] side record stored by the old build.
  const LEGACY_SOURCE = "e55b8c0fb14c836746ba2e2a7cd8f7b48391c41e0bfd84f9ba0c0597071479c4";
  const LEGACY_TICK0_FRAME = "1907fc374a359f32";
  const LEGACY_TICK2_CROWD = "fe88f67efe516c90";

  const currentSource = await checkpointSource(current.key);
  assert.ok(currentSource && currentSource !== LEGACY_SOURCE, "current build changes Amsterdam source stamp");
  const currentRun = createSession(current.input);
  const cur0 = currentRun.step();
  currentRun.step();
  const cur2 = currentRun.step();
  assert.notEqual(hash16(cur0.frame), LEGACY_TICK0_FRAME, "without legacy migration tick 0 frame drifts");
  assert.notEqual(hash16(cur2.frame.crowd), LEGACY_TICK2_CROWD, "without legacy migration tick 2 crowd drifts");

  const saved: SessionCheckpoint = {
    source: LEGACY_SOURCE,
    recording: "legacy-c722172a6-run",
    tick: 0,
    edits: [],
    loop: 0,
    log: [],
    laws: [],
    timeline: new TimelineHistory().snapshot(),
  };

  // Without legacy compilation, reopening a legacy save without a side record rejects the checkpoint and drifts.
  const unmigrated = await resolveSessionInput(project, saved, async () => undefined, async () => current);
  assert.equal(unmigrated, current);
  assert.equal(await checkpointFrame(saved, checkpointSource(unmigrated.key), async () => ({
    recording: "legacy-c722172a6-run",
    frame: cur0.frame,
    simTime: 0,
    localMinute: current.input!.settings.startMinute,
    events: [],
    messages: [],
    actResults: [],
  }), () => {}), null);

  // With legacy migration, reopening with NO side record recovers the exact c722172a6 input, tick 0, and tick 2 crowd,
  // and persists the migrated input for instant reuse on subsequent reloads.
  let migrated: SavedSessionInput | undefined;
  const design = await designStamp(project);
  const resumed = await resolveSessionInput(
    project,
    saved,
    async () => undefined,
    async () => current,
    async () => prepareSession(project, true, undefined, true),
    (prepared, stamp) => { migrated = { source: stamp, design, key: prepared.key!, input: prepared.input! }; },
  );
  assert.equal(await checkpointSource(resumed.key), LEGACY_SOURCE);
  assert.ok(migrated && migrated.source === LEGACY_SOURCE, "migrated legacy input is persisted");
  const legRun = createSession(resumed.input!);
  const leg0 = legRun.step();
  legRun.step();
  const leg2 = legRun.step();
  assert.equal(hash16(leg0.frame), LEGACY_TICK0_FRAME, "tick 0 matches recorded c722172a6 opening");
  assert.equal(hash16(leg2.frame.crowd), LEGACY_TICK2_CROWD, "tick 2 crowd matches recorded c722172a6 crowd");

  const recorded: RecordedTick = {
    recording: "legacy-c722172a6-run",
    frame: leg0.frame,
    simTime: 0,
    localMinute: resumed.input!.settings.startMinute,
    events: leg0.events,
    messages: [],
    actResults: [],
  };
  const previewed: number[] = [];
  const row = await checkpointFrame(saved, checkpointSource(resumed.key), async () => recorded, (reply) => previewed.push(reply.frame.tick));
  assert.equal(row, recorded);
  assert.deepEqual(previewed, [0]);

  // Subsequent reload reuses the persisted side record without recompiling, while edits and crowdLater still recompile.
  let compiled = 0;
  const reloaded = await resolveSessionInput(project, saved, async () => migrated, async () => { compiled++; return current; });
  assert.equal(compiled, 0);
  assert.equal(reloaded.key, migrated.key);
  assert.equal(await designStamp({ ...project, liveSession: { ...project.liveSession, civicDay: 2 } as typeof project.liveSession }), design);
  const afterEdit = await resolveSessionInput({ ...project, name: "Amsterdam Edited" }, saved, async () => migrated, async () => { compiled++; return current; });
  assert.equal(compiled, 1);
  assert.equal(afterEdit, current);
  const afterCrowdLater = await resolveSessionInput(project, { ...saved, crowdLater: true }, async () => migrated, async () => { compiled++; return current; });
  assert.equal(compiled, 2);
  assert.equal(afterCrowdLater, current);
});

// The stamps that the build before stored inputs (c722172a6) gave these sessions. Lights and racks have moved out of their lanes since.
test.each([
  ["paris", "dcd1fc64401ea11b24995a9bb13cb9a3b4edf23119f443b9fd57191dda34d724"],
  ["new-york", "c5b6fc64ea6372fa0acfb7eb42366521e735dffd77d6069c8148096078b45d56"],
  ["amsterdam-ndsm", "e26c769db3ed1646c4186cc811f0846f2ef705da4b0838dc04c35090d14760ff"],
  ["berlin-zehlendorf", "b93d1d210dfb54b68ab1e1e5218a3b15f18a3ddb9884c4344861937e89dbb0ec"],
])("a save of %s from before inputs were stored still finds its session", async (id, stamp) => {
  const project = validateSociety(structuredClone(registryDocument("society/" + id)));
  assert.equal(await checkpointSource((await prepareLoadedSession(project, true, undefined, undefined, true)).key), stamp);
}, 60_000);

// The same build's stamps for a flat with inner parts and children, and for two people steered by their minds.
test.each([
  ["scene-covid-couple", 0, "1d384c62e3b6a04c8d5670c263ce649db886104b7abde039e63c08f247af7431"],
  ["scene-covid-couple", 2, "88120cec646d6a60a78dfd80874c4efe027876393a56af4ce701480b693b5ef6"],
  ["scene-office-day", 2, "44f49c119c3ccf455fe9297903cc8d03aee8f36fbbb74788601e1d85c6d32710"],
  ["scene-clank-and-slop", 2, "cca298cc04f8c4810750fcee2c5b020edde628357264feab0657aaa757fd416a"],
  ["amsterdam-ndsm", 2, "d4b882b3cfae8e2d21c9947b908fd8f6b90b14d3c07e904cbff953c555eeef14"],
  ["paris", 2, "54634f3cf61bff4f5cad1e257699736607b618315f4aff8f263e46df6f5081eb"],
])("such a save of %s with %i steered people still finds its session", async (id, steered, stamp) => {
  const project = validateSociety(structuredClone(registryDocument("society/" + id)));
  if (steered) project.liveSession = { ...project.liveSession, agents: project.people.slice(0, steered).map((person) => person.id) };
  assert.equal(await checkpointSource((await prepareLoadedSession(project, true, undefined, undefined, true)).key), stamp);
}, 60_000);
