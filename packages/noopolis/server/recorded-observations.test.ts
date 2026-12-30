import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test, type TestContext } from "vitest";
import { WORLD_FRAMES_RELATIVE_PATH as frames } from "./composed-staging.ts";
import { readBehaviorRun } from "./headless-eval.ts";

const world = "organization/raw/noopolis/world.jsonl";
const line = JSON.stringify({ tick: 0, minute: 426, kind: "say", agent: "a", text: "Café?" }) + "\r\n";
const body = (tick: number, nested = tick) => JSON.stringify({ tick, frame: { tick: nested, agents: [{ id: "a", place: "kitchen" }] } }) + "\n";

async function recording(context: TestContext, data = body(0), speech = line, ticks = 1, step = 1) {
  const dir = await mkdtemp(join(tmpdir(), "noopolis-evidence-"));
  context.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const files = [];
  for (const [path, content] of [[frames, data], [world, speech]] as const) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), content);
    files.push({ path, bytes: Buffer.byteLength(content), sha256: createHash("sha256").update(content).digest("hex") });
  }
  const info = { schema: "noopolis.headless-run.v1", files, ticks, framesCount: ticks, simSecondsPerTick: step };
  const replace = (value: object) => writeFile(join(dir, "manifest.json"), JSON.stringify(value));
  await replace(info);
  return { dir, info, replace };
}

test("verify the recorded words and body frames before presenting them to any reviewer", async ctx => {
  const { dir } = await recording(ctx);
  const { trace, run } = await readBehaviorRun(dir);
  expect(run.integrity).toBe("checked");
  expect(trace.speech[0]?.text).toBe("Café?");
  await writeFile(join(dir, world), line.replace("?", "."));
  await expect(readBehaviorRun(dir)).rejects.toThrow(world);
  await writeFile(join(dir, world), line);
  await writeFile(join(dir, frames), body(0).replace("kitchen", "bedroom"));
  await expect(readBehaviorRun(dir)).rejects.toThrow(frames);
  await rm(join(dir, frames));
  await expect(readBehaviorRun(dir)).rejects.toThrow("ENOENT");
});

test("an incomplete or ambiguous manifest cannot silently fall back to a legacy recording", async ctx => {
  const { dir, info, replace } = await recording(ctx);
  for (const patch of [{ files: undefined }, { files: info.files.slice(1) }, { files: [...info.files, ...info.files] },
    { ticks: 2 }, { framesCount: 2 }, { simSecondsPerTick: 0 }, { files: info.files.map(f => ({ ...f, bytes: f.bytes + 1 })) }]) {
    await replace({ ...info, ...patch });
    await expect(readBehaviorRun(dir)).rejects.toThrow(/manifest|digest/u);
  }
  await replace({ ticks: 1, simSecondsPerTick: 1 });
  expect((await readBehaviorRun(dir)).run.integrity).toBe("unverified");
});

test("catch a missing initial tick or an inner frame with a different tick even when the hashes agree", async ctx => {
  for (const row of [body(1), body(0, 2)]) {
    const { dir } = await recording(ctx, row);
    await expect(readBehaviorRun(dir)).rejects.toThrow("recorded ticks");
  }
});

test("rebuild a fixed interval without leaking later receipts, prompts, movement or the end of a span", async ctx => {
  const say = { tick: 0, minute: 426, agent: "a", kind: "say", line: "L", to: "b", text: "Heading down?",
    place: "passing:stairs", estimatedSpeechSec: 3 };
  const speech = [say, { tick: 0, agent: "b", kind: "listening", line: "L" },
    { tick: 3, kind: "heard", agent: "b", line: "L", text: "Heading down?", band: "clear", as: "An" },
    { tick: 3, kind: "wake", agent: "b", heardLines: ["L"], text: "An said: “Heading down?”" },
    { tick: 3, kind: "say", line: "R", agent: "b", to: "a", text: "Going down now." },
  ].map(e => JSON.stringify(e) + "\n").join("");
  const framesText = Array.from({ length: 4 }, (_, tick) => JSON.stringify({ tick, frame: { tick, agents: [
    { id: "a", to: "shop", at: [1, 0, 0] }, { id: "b", to: "shop", at: [tick >= 2 ? 10 : 2, 0, 0] },
  ] } }) + "\n").join("");
  const { dir } = await recording(ctx, framesText, speech, 4);
  const full = await readBehaviorRun(dir);
  expect(full.trace.speech[0]?.heardBy).toEqual({ b: "clear" });
  expect(full.trace.speech[1]?.text).toBe("Going down now.");
  expect(full.body?.passingDistances).toHaveLength(3);
  const short = await readBehaviorRun(dir, false, 2);
  expect(short.run.integrity).toBe("checked");
  expect(short.manifest.ticks).toBe(4);
  expect(short.trace.durationSec).toBe(2);
  expect(short.trace.speech).toHaveLength(1);
  expect(short.trace.speech[0]?.heardBy).toEqual({ b: "pending" });
  expect(short.trace.sense).toHaveLength(0);
  expect(short.body?.passingDistances).toBeUndefined();
  expect(short.body?.frames).toBe(2);
  expect(short.body?.spans.map(s => s.end)).toEqual([2, 2]);
  expect((await readBehaviorRun(dir, false, 4)).trace).toEqual(full.trace);
  await writeFile(join(dir, frames), framesText.replace("10,0,0", "12,0,0"));
  await expect(readBehaviorRun(dir, false, 2)).rejects.toThrow(frames);
  await writeFile(join(dir, frames), framesText);
  await writeFile(join(dir, world), speech.replace("Going down now", "Still here"));
  await expect(readBehaviorRun(dir, false, 2)).rejects.toThrow(world);
});

test("require a positive interval on the grid and preserve the original tick scale", async ctx => {
  const { dir, replace } = await recording(ctx, body(0) + body(1), line, 2, 5);
  for (const n of [0, -1, 2, 2.5, 11, 15, NaN, Infinity]) await expect(readBehaviorRun(dir, false, n)).rejects.toThrow("ticks");
  expect((await readBehaviorRun(dir, false, 5)).trace).toMatchObject({ durationSec: 5, body: { frames: 1 } });
  await expect(readBehaviorRun(dir, true, 5)).rejects.toThrow("public observation");
  await replace({ ticks: 2, simSecondsPerTick: 5 });
  await expect(readBehaviorRun(dir, false, 5)).rejects.toThrow("sealed");
});

test("reject unknown ordering before prefix analysis even for events after the cut", async ctx => {
  for (const tail of [[1, 0], [0, undefined], [0, -1]]) {
    const raw = tail.map(tick => JSON.stringify({ tick, kind: "wake", agent: "a" }) + "\n").join("");
    const { dir } = await recording(ctx, body(0) + body(1), raw, 2);
    await expect(readBehaviorRun(dir, false, 1)).rejects.toThrow("ordered");
  }
});
