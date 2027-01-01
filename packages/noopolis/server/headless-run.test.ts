import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { registryDocument } from "@noopolis/builder/presets";
import { WORLD_RECORD } from "@noopolis/builder/society";
import { reduceRunRecords, writeDesign } from "@noopolis/model";
import { test, vi, type TestContext } from "vitest";
import { main, parseRunArgs } from "../bin/noopolis.ts";
import { listSealedRuns, readReplayFrame, RUNS_RELATIVE_DIR } from "./composed-replay.ts";
import { WORLD_FRAMES_RELATIVE_PATH, WORLD_FRAME_VERSION } from "./composed-staging.ts";
import { recordRun, type Digest } from "./headless-artifacts.ts";
import { MEASURE_RECORD, runHeadlessSociety, USAGE_RECORD } from "./headless-run.ts";

const target = "society/scene-covid-couple";
// At 07:00 the default cast can be asleep for this entire sample. Exercise a staffed shop.
const options = { target, startMinute: 560, model: { kind: "test" }, ticks: 15, simSecondsPerTick: 60, beatTicks: 3, seed: "phase0-test" } as const;

async function scratch(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-headless-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function checkFiles(dir: string, index: string) {
  const manifest = JSON.parse(await readFile(path.join(dir, index), "utf8")) as { runId: string; files: Digest[] };
  const disk = await readdir(dir, { recursive: true, withFileTypes: true });
  const paths = disk.filter((entry) => entry.isFile()).map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));
  assert.deepEqual(manifest.files.map((file) => file.path), paths.filter((name) => name !== index).sort());
  for (const file of manifest.files) {
    const bytes = await readFile(path.join(dir, file.path));
    assert.equal(file.bytes, bytes.length, file.path);
    assert.equal(file.sha256, createHash("sha256").update(bytes).digest("hex"), file.path);
  }
  return manifest;
}

async function rows(dir: string, name: string): Promise<Record<string, unknown>[]> {
  const text = await readFile(path.join(dir, name), "utf8");
  return text.trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
}

test("sealed runs replay each tick, isolate private captures and reproduce the same world in process", async (t) => {
  const root = await scratch(t);
  const outDir = path.join(root, RUNS_RELATIVE_DIR, "first");
  const first = await runHeadlessSociety({ ...options, outDir });
  const manifest = await checkFiles(outDir, "manifest.json");
  assert.deepEqual(manifest, first.manifest);
  assert.match(first.manifest.comparison?.sceneSha256 ?? "", /^[0-9a-f]{64}$/u);
  assert.deepEqual(first.manifest, {
    comparison: first.manifest.comparison,
    schema: "noopolis.headless-run.v1", runId: "first", projectId: "society-scene-covid-couple", seed: options.seed,
    ticks: 15, simSecondsPerTick: 60, framesCount: 15, model: { source: "test", model: "faux-1" },
    createdAt: new Date(first.manifest.createdAt).toISOString(), files: manifest.files,
  });
  assert.equal(existsSync(outDir + ".private"), false);
  assert.equal(existsSync(path.join(outDir, "organization/private")), false);
  const frames = { count: 15, firstTick: 0, lastTick: 14 };
  assert.deepEqual(await listSealedRuns(root), [{ id: "first", frames }]);
  for (const tick of [0, 10]) {
    const line = await readReplayFrame(root, "first", tick);
    assert.equal(line?.version, WORLD_FRAME_VERSION);
    assert.equal(line.tick, tick);
    assert.equal(line.frame.tick, tick);
    assert.ok(Array.isArray(line.frame.agents) && line.frame.agents.length > 0);
    if (tick === 0) {
      const shoppers: unknown[] = line.frame.agents;
      assert.ok(shoppers.some(p => p && typeof p === "object" && "id" in p && p.id === "nico"
        && "place" in p && p.place === "dia-market" && "room" in p && p.room === "checkout"),
      "a shopkeeper already at the till has a room on the very first frame");
    }
  }
  const world = await rows(outDir, WORLD_RECORD);
  assert.ok(world.some((row) => row.kind === "health" && row.event === "seeded" && row.agent === "nico"));
  assert.ok(world.some((row) => row.kind === "say"));
  assert.ok(world.some((row) => row.kind === "heard"));
  const liveMeasure = JSON.parse(await readFile(path.join(outDir, MEASURE_RECORD), "utf8")) as Record<string, unknown>;
  const replayMeasure = reduceRunRecords({
    frames: await readFile(path.join(outDir, WORLD_FRAMES_RELATIVE_PATH), "utf8"),
    worldEvents: await readFile(path.join(outDir, WORLD_RECORD), "utf8"),
  });
  assert.deepEqual(liveMeasure, replayMeasure);
  const memories = manifest.files.filter((file) => /^organization\/raw\/mneme\/[^/]+\/events\.jsonl$/u.test(file.path));
  assert.ok(memories.length > 0);
  const repeat = await runHeadlessSociety({ ...options, outDir: path.join(root, RUNS_RELATIVE_DIR, "second"), includePrivate: true });
  assert.deepEqual(await rows(repeat.outDir, WORLD_RECORD), world);
  assert.deepEqual(await rows(repeat.outDir, WORLD_FRAMES_RELATIVE_PATH), await rows(outDir, WORLD_FRAMES_RELATIVE_PATH));
  for (const memory of memories) {
    const events = await rows(outDir, memory.path);
    assert.ok(events.some((row) => row.type === "memory.registered" && row.content));
    // Mneme generates fresh timestamps and event ids. Compare the memories themselves to detect accumulated ledgers.
    assert.deepEqual((await rows(repeat.outDir, memory.path)).map((row) => row.content), events.map((row) => row.content));
  }
  assert.equal(existsSync(path.join(repeat.outDir, "organization/private")), false);
  await checkFiles(repeat.outDir, "manifest.json");
  assert.deepEqual(first.manifest.comparison, repeat.manifest.comparison);
  assert.equal(repeat.privateDir, repeat.outDir + ".private");
  const privateIndex = await checkFiles(repeat.privateDir, "private-manifest.json");
  assert.equal(privateIndex.runId, "second");
  assert.ok(privateIndex.files.every((file) => file.path.startsWith("organization/private/")));
  const calls = await rows(repeat.privateDir, "organization/private/noopolis/calls.jsonl");
  assert.ok(calls.length && calls.every((call) => call.tick === call.asked && Number(call.tick) % options.beatTicks === 0));
  assert.ok((await rows(repeat.privateDir, "organization/private/noopolis/councils.jsonl")).length);
  assert.deepEqual(await listSealedRuns(root), [{ id: "second", frames }, { id: "first", frames }]);
}, 60000);

test("run accepts a local design, derives a multi-day length and defaults to the project's seed and runs folder", async (t) => {
  const root = await scratch(t);
  const project = registryDocument(target);
  await writeFile(path.join(root, "noopolis.json"), writeDesign(project));
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  t.onTestFinished(() => { stdout.mockRestore(); });
  assert.equal(await main(["run", root, "--test-model", "--days", "2", "--sim-seconds-per-tick", "3600", "--beat-ticks", "12"]), 0);
  const [run] = await listSealedRuns(root);
  assert.ok(run);
  const dir = path.join(root, RUNS_RELATIVE_DIR, run.id);
  assert.equal(run.frames?.count, 48);
  const manifest = JSON.parse(await readFile(path.join(dir, "manifest.json"), "utf8")) as Record<string, unknown>;
  assert.equal(manifest.seed, project.id);
  assert.equal(manifest.simSecondsPerTick, 3600);
  assert.ok(stdout.mock.calls.some(([text]) => String(text).includes(dir) && String(text).includes("Frames: 48")));
}, 30000);

test("failed or repeated writes cannot publish a partial run or change an existing one", async (t) => {
  const root = await scratch(t);
  const dir = path.join(root, RUNS_RELATIVE_DIR, "partial");
  const info = { projectId: "local", createdAt: new Date().toISOString(), model: { source: "test", model: "faux-1" }, seed: "local", simSecondsPerTick: 60 } as const;
  const privateFile = { path: "organization/private/daimon/a/private-training/pi/raw/turn.json", text: "private" };
  await assert.rejects(recordRun(dir, true, info, async (append, emit) => {
    await append("partial");
    await emit(privateFile);
    await emit({ path: "organization/raw/mneme/a/events.jsonl", text: "unfinished" });
    throw Error("interrupted");
  }), /interrupted/);
  assert.deepEqual(await readdir(path.dirname(dir)), []);
  const early = { path: "organization/raw/mneme/a/events.jsonl", text: "early\n" };
  await assert.rejects(recordRun(dir, false, info, async (_append, emit) => { await emit(early); return [early]; }), /exist/i);
  assert.deepEqual(await readdir(path.dirname(dir)), []);
  await recordRun(dir, false, info, async (_append, emit) => { await emit(privateFile); await emit(early); return []; });
  assert.equal(await readFile(path.join(dir, early.path), "utf8"), early.text);
  assert.equal(existsSync(path.join(dir, privateFile.path)), false);
  await assert.rejects(recordRun(dir, true, info, async () => []), /empty output/);
  assert.equal(existsSync(dir + ".private"), false);
  const next = await recordRun(dir + "-2", true, info, async () => [privateFile]);
  assert.equal(existsSync(path.join(next.outDir, privateFile.path)), false);
  assert.ok(next.privateDir);
  assert.equal(await readFile(path.join(next.privateDir, privateFile.path), "utf8"), privateFile.text);
});

test("run parses endpoint options, explains usage and distinguishes invalid arguments from runtime errors", async (t) => {
  const root = await scratch(t);
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  t.onTestFinished(() => { stdout.mockRestore(); stderr.mockRestore(); });
  assert.deepEqual(parseRunArgs([target, "--endpoint", "http://localhost:9999/v1", "--model=m", "--api-key", "secret", "--include-private",
    "--ticks=15", "--seed", "s", "--out", root, "--beat-ticks", "3", "--sim-seconds-per-tick", "60"]), {
    target, model: { kind: "endpoint", baseUrl: "http://localhost:9999/v1", model: "m", apiKey: "secret" },
    includePrivate: true, ticks: 15, seed: "s", outDir: root, beatTicks: 3, simSecondsPerTick: 60,
  });
  assert.deepEqual(parseRunArgs([target, "--test-model", "--personal-choice", "plain", "--personal-expression", "personal"]).mindConfig,
    { personal: { mode: "plain", expression: "personal" } });
  assert.deepEqual(parseRunArgs([target, "--test-model", "--personal-choice", "plain"]).mindConfig, { personal: { mode: "plain" } });
  assert.deepEqual(parseRunArgs([target, "--endpoint", "http://localhost/v1", "--model", "m", "--structured-actions", "--deliberation", "s1", "--personal-choice", "words"]).mindConfig,
    { deliberation: "s1", personal: { mode: "words" } });
  for (const args of [
    [], [target], ["--test-model"], [target, "--endpoint", "http://localhost"], [target, "--model", "m"],
    [target, "--endpoint", "invalid", "--model", "m"], [target, "--test-model", "--api-key", "secret"],
    [target, "--test-model", "--endpoint", "http://localhost", "--model", "m"],
    ...[["extra"], ["--ticks", "0"], ["--beat-ticks", "-1"], ["--sim-seconds-per-tick", "1.5"], ["--days", "x"],
      ["--days=1", "--ticks=15"], ["--bad"], ["--out"], ["--personal-choice", "words"], ["--personal-choice", "other"],
      ["--personal-expression", "personal"], ["--personal-choice", "plain", "--personal-expression", "other"]].map((args) => [target, "--test-model", ...args]),
  ]) {
    assert.throws(() => parseRunArgs(args));
    assert.equal(await main(["run", ...args]), 2);
  }
  assert.equal(await main(["run", "--help"]), 0);
  assert.ok(stdout.mock.calls.some(([text]) => String(text).includes("noopolis run") && String(text).includes("--test-model")));
  assert.equal(await main(["run", root, "--test-model"]), 1);
  assert.ok(stderr.mock.calls.every(([text]) => !String(text).includes("secret")));
});

test("provider pauses hold the clock and a rate limit beyond budget never seals a run", async (t) => {
  const root = await scratch(t);
  const request = vi.spyOn(globalThis, "fetch");
  t.onTestFinished(() => { request.mockRestore(); });
  const limit = (s: number) => new Response("do not echo private diagnostic", { status: 429, headers: { "retry-after": String(s) } });
  const config = { ...options, ticks: 2, model: { kind: "endpoint", baseUrl: "https://example.invalid/v1", model: "test" } } as const;
  const args = [target, "--endpoint", config.model.baseUrl, "--model", "test", "--provider-wait-sec"];
  assert.equal(parseRunArgs([...args, "900"]).providerWaitSec, 900);
  for (const value of ["0", "-1", "300.5", "86401"]) assert.throws(() => parseRunArgs([...args, value]));
  assert.throws(() => parseRunArgs([target, "--test-model", "--provider-wait-sec", "1"]));
  request.mockImplementation(async () => limit(6068));
  await assert.rejects(runHeadlessSociety({ ...config, outDir: path.join(root, "failed"), providerWaitSec: 1 }),
    /^Error: Model call failed at tick 0 \(HTTP 429, retry after 6068s\)$/u);
  assert.deepEqual(await readdir(root), []);
  const waits: number[] = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  t.onTestFinished(() => { vi.useRealTimers(); });
  request.mockResolvedValueOnce(limit(6068)).mockImplementation(async () => Response.json({ choices: [{ message: { content: "Quiet." } }] }));
  const delayed = await runHeadlessSociety({ ...config, outDir: path.join(root, "after"), providerWaitSec: 6068,
    onProviderWait: sec => { waits.push(sec); vi.setSystemTime(Date.now() + sec * 1000); } });
  const plain = await runHeadlessSociety({ ...config, outDir: path.join(root, "before") });
  assert.deepEqual(waits, [6068]);
  assert.equal(delayed.usage.providerWaitMs, 6068000);
  assert.equal(plain.usage.providerWaitMs, undefined);
  assert.equal(delayed.manifest.framesCount, 2);
  const frames = (dir: string) => readFile(path.join(dir, WORLD_FRAMES_RELATIVE_PATH), "utf8");
  assert.equal(await frames(delayed.outDir), await frames(plain.outDir));
}, 30000);

test("a failed endpoint call exits 1 without sealing the run or printing credentials", async (t) => {
  const root = await scratch(t);
  const out = path.join(root, "failed");
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const request = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("Denied secret-key", { status: 401 }));
  t.onTestFinished(() => { request.mockRestore(); stderr.mockRestore(); });
  const code = await main(["run", target, "--start-minute", "560", "--ticks", "2", "--sim-seconds-per-tick", "60", "--seed", options.seed,
    "--out", out, "--endpoint", "https://example.invalid/v1", "--model", "mock", "--api-key", "secret-key", "--include-private"]);
  assert.equal(code, 1);
  const [url, init] = request.mock.calls[0] ?? [];
  assert.equal(url, "https://example.invalid/v1/chat/completions");
  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer secret-key");
  assert.equal(new Headers(init?.headers).get("x-caller"), "noopolis");
  const errors = stderr.mock.calls.map(([text]) => String(text)).join("");
  assert.match(errors, /tick 0 .*HTTP 401/);
  assert.doesNotMatch(errors, /secret-key/);
  assert.deepEqual(await readdir(root), []);
}, 30000);

test("endpoint runs record cached token telemetry in usage-summary.json and scale cleanly over a full 24h test-model day", async (t) => {
  const root = await scratch(t);
  const outEndpoint = path.join(root, RUNS_RELATIVE_DIR, "cached-endpoint");
  let reqSeq = 0;
  const mockFetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    reqSeq += 1;
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("x-caller"), "noopolis-calib");
    const body = JSON.parse(String(init?.body)) as { messages: { role: string; content: string }[] };
    const last = body.messages.at(-1)?.content ?? "";
    const content = last.includes("FOLLOW:")
      ? "FOLLOW: Persona\nSAY: Fresh morning reply number " + reqSeq + " over mate."
      : last.includes("Now advise ") ? "Keep breakfast gentle." : "Quiet morning remark number " + reqSeq + ".";
    return Response.json({
      usage: { prompt_tokens: 1200, completion_tokens: 30, prompt_tokens_details: { cached_tokens: reqSeq > 1 ? 900 : 0 } },
      choices: [{ message: { content } }],
    });
  });
  t.onTestFinished(() => { mockFetch.mockRestore(); });

  const endpointRun = await runHeadlessSociety({
    target, startMinute: options.startMinute, ticks: 12, simSecondsPerTick: 60, beatTicks: 2, seed: "cache-test", outDir: outEndpoint, includePrivate: true,
    caller: "noopolis-calib", councilMode: "selective",
    model: { kind: "endpoint", baseUrl: "https://subproxy.local:8317/v1", model: "gemini-neon", apiKey: "test-key" },
  });
  assert.ok(endpointRun.usage.calls > 1);
  assert.ok(endpointRun.usage.cacheReadTokens > 0);
  assert.ok(endpointRun.usage.cacheHitRate > 0.5);
  const savedUsage = JSON.parse(await readFile(path.join(endpointRun.privateDir!, USAGE_RECORD), "utf8")) as Record<string, unknown>;
  assert.deepEqual(savedUsage, endpointRun.usage);

  mockFetch.mockRestore();
  // Zero-token 24h scaling stress test (1,440 ticks @ 60s/tick, selective councils) completes cleanly with bounded state.
  const out24h = path.join(root, RUNS_RELATIVE_DIR, "stress-24h");
  const fullDay = await runHeadlessSociety({
    target, days: 1, simSecondsPerTick: 60, beatTicks: 15, seed: "scale-24h", outDir: out24h, includePrivate: true,
    councilMode: "selective", model: { kind: "test" },
  });
  assert.equal(fullDay.manifest.ticks, 1440);
  assert.equal(fullDay.manifest.framesCount, 1440);
  assert.ok(fullDay.usage.calls > 0);
  assert.ok((fullDay.usage.byPurpose["talk"] ?? 0) > 0, "selective mode should emit fast talk turns");
  assert.ok((fullDay.usage.byPurpose["council"] ?? 0) > 0, "selective mode should preserve salient councils");
}, 90000);


test("a model-driven resident makes the same choices with or without a private training export", async t => {
  const root = await scratch(t);
  const run = async (includePrivate: boolean) => runHeadlessSociety({ ...options, target,
    llmAgents: ["lucia"], ticks: 9, beatTicks: 1,
    outDir: path.join(root, includePrivate ? "full" : "public"), includePrivate,
  });
  const portable = await run(false), full = await run(true);
  assert.ok(full.privateDir);
  assert.equal(portable.privateDir, undefined);
  const all = await checkFiles(full.privateDir, "private-manifest.json");
  assert.ok(all.files.some(f => f.path.includes("/lucia/private-training/") && f.path.endsWith("/provider-exchange.json")));
  for (const run of [portable, full]) {
    assert.ok(run.manifest.files.every(f => !f.path.includes("private-training")));
    await checkFiles(run.outDir, "manifest.json");
  }
  for (const path of [WORLD_RECORD, WORLD_FRAMES_RELATIVE_PATH]) {
    assert.deepEqual(await rows(portable.outDir, path), await rows(full.outDir, path));
  }
  const ledger = "organization/raw/mneme/lucia/events.jsonl";
  const contents = async (dir: string) => {
    const events = await rows(dir, ledger);
    const positions = new Map(events.map((row, i) => [row.id, i]));
    // IDs and the order of same-millisecond parents are fresh on each run.
    const manuals = new Map<string, string>();
    const parent = (id: string) => {
      if (!/^daimon:lucia-manual-\d+-\d+$/.test(id)) return String(positions.get(id) ?? id);
      if (!manuals.has(id)) manuals.set(id, "manual-" + manuals.size);
      return manuals.get(id);
    };
    return events.map(({ type, content, parentEventIds }) => ({
      type, content: JSON.stringify(content).replace(/Recalled (evt_[\da-f-]+):/gu, (_s, id: string) => {
        assert.ok(positions.has(id));
        return "Recalled #" + positions.get(id) + ":";
      }),
      parents: Array.isArray(parentEventIds) ? parentEventIds.map(parent).sort() : [],
    }));
  };
  const recorded = await contents(full.outDir);
  assert.ok(recorded.some(e => e.type === "memory.claimed"));
  assert.deepEqual(await contents(portable.outDir), recorded);
}, 30000);

test("the structured temperature is explicit, finite and confined to endpoint decisions", () => {
  const args = [target, "--endpoint", "https://example.invalid/v1", "--model", "m"];
  const opt = "--action-temperature", format = "--structured-actions";
  for (const value of ["0", ".85", "2"]) {
    const { model } = parseRunArgs([...args, format, opt, value]);
    assert.ok(model.kind === "endpoint");
    assert.equal(model.actionTemperature, Number(value));
  }
  assert.throws(() => parseRunArgs([...args, opt, "1"]), /structured-actions/);
  assert.throws(() => parseRunArgs([target, "--test-model", opt, "1"]), /test-model/);
  for (const value of ["-0.1", "0xff", "Infinity", "NaN", "2.001", "1foo", "0x1", " "])
    assert.throws(() => parseRunArgs([...args, format, opt + "=" + value]), /action-temperature/);
});
