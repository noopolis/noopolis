import assert from "node:assert/strict";
import { test } from "vitest";
import { RecordingStore, readRecordingLine, recordingLine, scannedTick, type RecordedTick } from "./session-recording.ts";
import { openSessionRecorder } from "./session-recorder.ts";

const recorded = (tick: number, agents = 3): RecordedTick & { frame: { tick: number; agents: { id: string; at: number[] }[] } } => ({
  frame: { tick, agents: Array.from({ length: agents }, (_, i) => ({ id: "agent-" + i, at: [tick + i / 3, 0.315, 3 - tick * 1.7] })) },
  simTime: tick * 15, localMinute: 480 + tick / 4, events: [{ kind: "presence.arrived", actor: "agent-0", tick }], messages: [], actResults: [],
});

test("the frame replayed at a tick is the frame recorded at that tick", () => {
  const store = new RecordingStore();
  for (let tick = 0; tick < 50; tick++) store.add(tick, recordingLine(recorded(tick)));
  for (const tick of [0, 17, 49]) {
    const found = store.read(tick);
    assert.equal(found?.tick, tick);
    const { frame, simTime, localMinute, events, messages, actResults } = readRecordingLine(found.line);
    assert.deepEqual({ frame, simTime, localMinute, events, messages, actResults }, recorded(tick));
  }
});

test("a tick between recorded ones reads the nearest before it, and after reads the next one", () => {
  const store = new RecordingStore();
  for (const tick of [2, 5, 9]) store.add(tick, recordingLine(recorded(tick)));
  assert.equal(store.read(7)?.tick, 5);
  assert.equal(store.read(0)?.tick, 2);
  assert.equal(store.read(40)?.tick, 9);
  assert.equal(store.read(5, true)?.tick, 9);
  assert.equal(store.read(9, true), null);
});

test("a tick at or before the last one starts the history again from there", () => {
  const store = new RecordingStore();
  for (let tick = 0; tick < 10; tick++) store.add(tick, recordingLine(recorded(tick)));
  store.add(4, recordingLine(recorded(4, 1)));
  assert.deepEqual(store.stats().lastTick, 4);
  assert.equal(readRecordingLine(store.read(8)!.line).frame.tick, 4);
});

test("over its budget the store thins the older half and keeps the whole span", () => {
  const one = new RecordingStore();
  one.add(0, recordingLine(recorded(0, 40)));
  const budget = one.stats().bytes * 60;
  const store = new RecordingStore(budget);
  for (let tick = 0; tick < 400; tick++) store.add(tick, recordingLine(recorded(tick, 40)));
  const stats = store.stats();
  assert.ok(stats.bytes <= budget, JSON.stringify(stats));
  assert.equal(stats.firstTick, 0);
  assert.equal(stats.lastTick, 399);
  assert.equal(store.read(398)?.tick, 398, "the newest ticks stay whole");
  assert.ok(stats.count < 100, JSON.stringify(stats));
});

test("a world worker's frames reach the recording over the channel the page hands it", async () => {
  const recorder = openSessionRecorder();
  let world: MessagePort | undefined;
  recorder.connect({ postMessage: (message: { port: MessagePort }) => { world = message.port; } });
  for (let tick = 0; tick < 5; tick++) world?.postMessage({ type: "add", tick: recorded(tick) });
  for (let tick = 0; tick < 5; tick++) recorder.saw(tick);
  assert.deepEqual(recorder.range(), { first: 0, last: 4 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const { frame, simTime } = (await recorder.read(3))!;
  assert.deepEqual({ frame, simTime }, { frame: recorded(3).frame, simTime: recorded(3).simTime });
  assert.equal((await recorder.read(3, true))?.frame.tick, 4);
  world?.postMessage({ type: "add", tick: recorded(0) });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await recorder.read(3))?.frame.tick, 0, "a new session's tick 0 starts the recording again");
  world?.close();
  recorder.dispose();
});

test("reopening packed rows preserves the same bounded history through a rewind", () => {
  const disk = new Map<number, Uint8Array>();
  const live = new RecordingStore(4096);
  for (const tick of [...Array.from({ length: 150 }, (_, i) => i), 120]) {
    const { removed, packed } = live.add(tick, recordingLine(recorded(tick)));
    for (const old of removed) disk.delete(old);
    disk.set(tick, packed);
  }
  const reopened = new RecordingStore(4096);
  for (const [tick, packed] of disk) reopened.insert(tick, packed);
  assert.deepEqual(reopened.stats(), live.stats());
  assert.ok(disk.size < 120);
  for (let tick = 0; tick < 150; tick++) assert.deepEqual(reopened.read(tick), live.read(tick));
});

test("a scan reads what happened on the ticks after one, without their frames", () => {
  const store = new RecordingStore();
  for (const tick of [1, 3, 5, 7]) store.add(tick, recordingLine(recorded(tick)));
  const rows = store.scan(3, 2);
  assert.deepEqual(rows.map((row) => row.tick), [5, 7]);
  const first = scannedTick(rows[0]!.line);
  assert.deepEqual(first, { tick: 5, simTime: 75, localMinute: 480 + 5 / 4, events: [{ kind: "presence.arrived", actor: "agent-0", tick: 5 }], messages: [], actResults: [] });
  assert.equal("frame" in first, false);
  assert.deepEqual(store.scan(7, 10), []);
  assert.deepEqual(store.scan(-1, 1).map((row) => row.tick), [1]);
});

test("the recorder answers a scan through its port", async () => {
  const recorder = openSessionRecorder();
  let world: MessagePort | undefined;
  recorder.connect({ postMessage: (message: { port: MessagePort }) => { world = message.port; } });
  for (let tick = 0; tick < 6; tick++) world?.postMessage({ type: "add", tick: recorded(tick) });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const ticks = await recorder.scan(2, 2);
  assert.deepEqual(ticks.map((tick) => tick.tick), [3, 4]);
  assert.deepEqual(ticks[0]?.events, recorded(3).events);
  world?.close();
  recorder.dispose();
});

test("the recorder tracks contiguous spans across coarse-seek gaps", () => {
  const recorder = openSessionRecorder();
  try {
    for (let t = 0; t <= 10; t++) recorder.saw(t);
    recorder.saw(500);
    recorder.saw(501);
    assert.equal(recorder.has(5), true);
    assert.equal(recorder.has(250), false);
    assert.equal(recorder.has(500), true);
    assert.equal(recorder.has(501), true);
  } finally {
    recorder.dispose();
  }
});

test("the store's spans are runs of consecutive ticks, split by any tick missing", () => {
  const store = new RecordingStore();
  for (const tick of [0, 1, 2, 3, 5, 100, 101, 108, 7500, 7501, 7504]) store.add(tick, recordingLine(recorded(tick, 0)));
  assert.deepEqual(store.runs(), [[0, 3], [5, 5], [100, 101], [108, 108], [7500, 7501], [7504, 7504]]);
  assert.deepEqual(new RecordingStore().runs(), []);
});

test("each saved landing stays selectable through repeated jumps, before and after a restore", async () => {
  const recorder = openSessionRecorder();
  let world: MessagePort | undefined;
  recorder.connect({ postMessage: (message: { port: MessagePort }) => { world = message.port; } });
  try {
    // Opened at 0, jumped to 13, to 35, stepped to 36, then jumped to 90.
    for (const tick of [0, 13, 35, 36, 90]) {
      world?.postMessage({ type: "add", tick: recorded(tick, 0) });
      recorder.saw(tick);
    }
    const selectable = (): boolean[] => [0, 1, 12, 13, 14, 35, 36, 37, 89, 90].map((tick) => recorder.has(tick));
    const expected = [true, false, false, true, false, true, true, false, false, true];
    assert.deepEqual(selectable(), expected, "before the reload");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal((await recorder.read(13))?.frame.tick, 13);
    await recorder.restore(90);
    assert.deepEqual(selectable(), expected, "after the restore, the saved frame keys");
  } finally {
    world?.close();
    recorder.dispose();
  }
});

test("a reset before the restore's reply keeps the old spans out", async () => {
  const recorder = openSessionRecorder();
  let world: MessagePort | undefined;
  recorder.connect({ postMessage: (message: { port: MessagePort }) => { world = message.port; } });
  try {
    for (const tick of [0, 1, 2, 100, 101, 108, 500]) world?.postMessage({ type: "add", tick: recorded(tick, 0) });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await recorder.restore(500);
    // Short gaps stay gaps: only the saved ticks themselves count.
    assert.deepEqual([99, 100, 101, 102, 107, 108, 109].map((tick) => recorder.has(tick)), [false, true, true, false, false, true, false]);
    const pending = recorder.restore(500);
    recorder.reset();
    recorder.saw(0);
    await pending;
    assert.deepEqual([recorder.has(100), recorder.has(0), recorder.range()], [false, true, { first: 0, last: 0 }]);
  } finally {
    world?.close();
    recorder.dispose();
  }
});

test("after a reload the recorder knows only the spans the recording kept, up to the tick it resumes at", async () => {
  // Before the reload the run played ticks 0 to 17, jumped to 7500, played to 7504 and saved; a stale tick 9000 lies past it.
  const recorder = openSessionRecorder();
  let world: MessagePort | undefined;
  recorder.connect({ postMessage: (message: { port: MessagePort }) => { world = message.port; } });
  try {
    for (const tick of [...Array.from({ length: 18 }, (_, i) => i), 7500, 7501, 7502, 7503, 7504]) world?.postMessage({ type: "add", tick: recorded(tick, 0) });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const restored = recorder.restore(7504);
    recorder.saw(7505);
    await restored;
    assert.deepEqual([3, 17, 18, 47, 7499, 7500, 7504, 7505, 7506].map((tick) => recorder.has(tick)), [true, true, false, false, false, true, true, true, false]);
    assert.deepEqual(recorder.range(), { first: 0, last: 7505 });
  } finally {
    world?.close();
    recorder.dispose();
  }
});
