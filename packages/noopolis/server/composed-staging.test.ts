import assert from "node:assert/strict";
import { appendFile, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { recordingLine } from "@noopolis/builder/live";
import {
  findStagingDir,
  formatWorldFrameLine,
  parseWorldFrameLines,
  readDynamicsTicks,
  readLastWorldFrame,
  readWorldFrameLines,
  stagingPrefix,
  worldFramesLocation,
  WORLD_FRAMES_RELATIVE_PATH,
} from "./composed-staging.ts";
import { tempFolder } from "./live-run-test-support.ts";

const row = (tick: number): string => `${JSON.stringify({ version: "simfile.dynamics-run-frame.v1", tick, objects: [] })}\n`;

test("the staging directory is the one hidden sibling named after the run folder, until the run seals", async (t) => {
  const root = await tempFolder(t);
  const out = path.join(root, "runs", "run-a");
  assert.equal(stagingPrefix(out), ".run-a.staging-");
  assert.equal(await findStagingDir(out), undefined, "nothing exists yet");
  const staging = path.join(root, "runs", ".run-a.staging-x1");
  await mkdir(path.join(staging, "raw"), { recursive: true });
  await mkdir(path.join(root, "runs", ".other.staging-y"), { recursive: true });
  const found = await findStagingDir(out);
  assert.ok(found?.endsWith(".run-a.staging-x1"));
  assert.equal((await worldFramesLocation(out))?.sealed, false);
  await mkdir(path.join(root, "runs", ".run-a.staging-x2"));
  assert.equal(await findStagingDir(out), undefined, "two candidates are ambiguous");
  await writeFile(path.join(staging, "manifest.json"), "{}");
  await rename(staging, out);
  const sealed = await worldFramesLocation(out);
  assert.deepEqual(sealed && { sealed: sealed.sealed, file: sealed.file }, { sealed: true, file: path.join(out, WORLD_FRAMES_RELATIVE_PATH) });
});

test("dynamics ticks only advance, skip other lines, and wait for a torn line", async (t) => {
  const staging = await tempFolder(t);
  await mkdir(path.join(staging, "raw"));
  const frames = path.join(staging, "raw", "frames.jsonl");
  assert.deepEqual(await readDynamicsTicks(staging, 0), { maxTick: -1, nextOffsetBytes: 0 });
  await writeFile(frames, `${JSON.stringify({ version: "simfile.dynamics-run-frames-header.v1" })}\n${row(0)}${row(1)}${row(1)}not json\n`);
  const first = await readDynamicsTicks(staging, 0);
  assert.equal(first.maxTick, 1);
  await appendFile(frames, row(3).slice(0, 20));
  const torn = await readDynamicsTicks(staging, first.nextOffsetBytes, first.maxTick);
  assert.equal(torn.maxTick, 1);
  assert.equal(torn.nextOffsetBytes, first.nextOffsetBytes, "the torn line is not consumed");
  await appendFile(frames, row(3).slice(20) + row(2));
  const rest = await readDynamicsTicks(staging, torn.nextOffsetBytes, torn.maxTick);
  assert.equal(rest.maxTick, 3, "a lower tick later never moves it back");
});

test("world frame lines round-trip, skip foreign shapes and leave a torn tail", async (t) => {
  const dir = await tempFolder(t);
  const file = path.join(dir, "frames.jsonl");
  const body = [
    formatWorldFrameLine(0, { tick: 0, agents: [] }),
    `${JSON.stringify({ version: "other.v1", tick: 1, frame: {} })}\n`,
    formatWorldFrameLine(2, { tick: 2, agents: [{ id: "a" }] }),
  ].join("");
  await writeFile(file, `${body}${formatWorldFrameLine(3, { tick: 3 }).slice(0, 25)}`);
  const parsed = await readWorldFrameLines(file, 0);
  assert.deepEqual(parsed.lines.map((l) => l.tick), [0, 2]);
  assert.equal(parsed.nextOffsetBytes, Buffer.byteLength(body));
  const last = await readLastWorldFrame(file);
  assert.equal(last.line?.tick, 2);
  assert.equal(last.endOffsetBytes, Buffer.byteLength(body));
  assert.deepEqual(parseWorldFrameLines(Buffer.from(body), Buffer.byteLength(formatWorldFrameLine(0, { tick: 0, agents: [] }))).lines.map((l) => l.tick), [2]);
  const small = await readLastWorldFrame(file, 40);
  assert.equal(small.line, undefined, "a tail too short for one whole line yields none");
});

test("a browser session recording line reads as a run folder's world frame line", () => {
  const frame = { tick: 7, loop: 0, agents: [{ id: "ana", place: "cafe" }] };
  const line = recordingLine({ frame, simTime: 105, localMinute: 481.75, events: [], messages: [], actResults: [] }) + "\n";
  assert.deepEqual(parseWorldFrameLines(Buffer.from(line), 0).lines, [{ version: "noopolis.world-live-frame.v1", tick: 7, frame }]);
  assert.match(line.slice(0, 120), /"tick":7/u);
});
