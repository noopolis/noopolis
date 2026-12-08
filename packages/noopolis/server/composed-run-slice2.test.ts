// Slices 2, 3 and 5 on the server: world frames from the run's ticks, the relay, the act stub, and sealed replay.
import assert from "node:assert/strict";
import { appendFile, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { compileProject, validateSociety } from "@noopolis/model";
import { liveSessionFiles } from "@noopolis/builder/live";
import { amsterdamPilotSociety } from "@noopolis/builder/presets";
import { writeComposedRunState, type ComposedRunState } from "./composed-run-state.ts";
import { formatWorldFrameLine, WORLD_FRAMES_RELATIVE_PATH } from "./composed-staging.ts";
import { stopWorldPump } from "./composed-world-pump.ts";
import { openWorldEngine } from "./composed-world-engine.ts";
import { stubProbes, tempFolder } from "./live-run-test-support.ts";
import { startNoopolis } from "./server.ts";

const dynamicsRow = (tick: number): string => `${JSON.stringify({ version: "simfile.dynamics-run-frame.v1", tick, objects: [] })}\n`;

async function pilotFolder(t: TestContext): Promise<string> {
  const root = await tempFolder(t);
  const files = compileProject(validateSociety(amsterdamPilotSociety()), liveSessionFiles);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
  return root;
}

async function liveRunState(root: string, runId: string): Promise<{ state: ComposedRunState; staging: string }> {
  const runsDir = path.join(root, ".noopolis", "runs");
  const staging = path.join(runsDir, `.${runId}.staging-test`);
  await mkdir(path.join(staging, "raw"), { recursive: true });
  const state: ComposedRunState = {
    version: 1, pid: process.pid, startedAt: Date.now(), projectDir: root, simfilePath: path.join(root, "Simfile"),
    runId, supportRoot: path.join(root, ".noopolis", "composed-support", runId),
    journalPath: path.join(root, ".noopolis", "composed-support", runId, "journal", "phase-journal.json"),
    runOutDir: path.join(runsDir, runId), dockerContext: "default",
  };
  await mkdir(path.dirname(state.journalPath), { recursive: true });
  await writeFile(state.journalPath, JSON.stringify({ current_phase: "organization_ready", request: { run_id: runId } }));
  await writeComposedRunState(root, state);
  return { state, staging };
}

interface StreamEvent { event: string; data: Record<string, unknown> & { tick: number } }

async function readEvents(res: Response, until: (events: StreamEvent[]) => boolean, timeoutMs: number) {
  const events: StreamEvent[] = [];
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;
  let pending: ReturnType<typeof reader.read> | null = null;
  while (Date.now() < deadline && !until(events)) {
    pending ??= reader.read();
    const chunk = await Promise.race([pending, new Promise<null>((r) => setTimeout(() => r(null), 300))]);
    if (!chunk) continue;
    pending = null;
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    for (let cut = buffer.indexOf("\n\n"); cut >= 0; cut = buffer.indexOf("\n\n")) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const name = /^event: (.+)$/mu.exec(block)?.[1];
      const data = /^data: (.+)$/mu.exec(block)?.[1];
      if (name && data) events.push({ event: name, data: JSON.parse(data) });
    }
  }
  await reader.cancel().catch(() => {});
  return events;
}

test("the project's preview engine steps in Node and its frames carry the pilot's crowd", { timeout: 60_000 }, async (t) => {
  const root = await pilotFolder(t);
  const engine = await openWorldEngine(root, path.join(root, ".noopolis", "engine-work"));
  assert.ok(engine.simSecondsPerTick > 0);
  const frames = engine.stepTo(3);
  assert.deepEqual(frames.map((f) => f.tick), [0, 1, 2, 3]);
  const agents = (frames[3] as { agents?: unknown[] }).agents ?? [];
  assert.equal(agents.length, 1, "the one named agent is in the frame");
  assert.ok((frames[3] as { crowd?: unknown }).crowd, "and the crowd of 200 is summarised beside it");
  assert.deepEqual(JSON.parse(JSON.stringify(frames[3])), frames[3], "a frame is plain JSON");
});

test("the relay streams world frames as the run's dynamics ticks advance, behind the session token", { timeout: 90_000 }, async (t) => {
  const root = await pilotFolder(t);
  const { staging } = await liveRunState(root, "relay-run");
  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  const real = await realpath(root);
  t.onTestFinished(() => { stopWorldPump(real); return new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }); });

  assert.equal((await fetch(new URL("api/live-run/world-frames/stream", url))).status, 401);
  const res = await fetch(new URL("api/live-run/world-frames/stream", url), { headers: { "X-Noopolis-Token": token } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/event-stream/u);

  const frames = path.join(staging, "raw", "frames.jsonl");
  await writeFile(frames, `${JSON.stringify({ version: "simfile.dynamics-run-frames-header.v1" })}\n${dynamicsRow(0)}${dynamicsRow(1)}`);
  setTimeout(() => { void appendFile(frames, dynamicsRow(2) + dynamicsRow(3)); }, 1500);
  const events = await readEvents(res, (all) => all.filter((e) => e.event === "frame").length >= 4, 30_000);
  const ticks = events.filter((e) => e.event === "frame").map((e) => e.data.tick as number);
  assert.deepEqual(ticks.slice(0, 4), [0, 1, 2, 3]);
  assert.ok(events.some((e) => e.event === "state" && e.data.active === true && e.data.organizationReady === true && Number(e.data.simTick) >= 1));
  const file = await readFile(path.join(staging, WORLD_FRAMES_RELATIVE_PATH), "utf8");
  assert.equal(file.trim().split("\n").length >= 4, true, "the same frames are on disk beside the run's dynamics");
});

test("status grants the dam guide its affordances and a world act is queued, never claimed as delivered", async (t) => {
  const root = await pilotFolder(t);
  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }));
  const origin = url.replace(/\/$/u, "");
  const status = await (await fetch(new URL("api/live-run/status", url), { headers: { "X-Noopolis-Token": token } })).json() as
    { world: { affordances: Record<string, string[]>; actStub: boolean } };
  assert.deepEqual(status.world.affordances["dam-guide"], ["affordance:go"]);
  assert.equal(status.world.actStub, true);

  const post = (body: unknown) => fetch(new URL("api/live-run/world-act", url), {
    method: "POST",
    headers: { "X-Noopolis-Token": token, "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify(body),
  });
  const ok = await post({ agentId: "dam-guide", affordance: "go", target: "dam-square", input: { by: "09:30" } });
  assert.equal(ok.status, 202);
  const queued = await ok.json() as { queued: boolean; forwarded: boolean; file: string };
  assert.deepEqual({ queued: queued.queued, forwarded: queued.forwarded }, { queued: true, forwarded: false });
  const record = JSON.parse(await readFile(path.join(root, queued.file), "utf8")) as { agentId: string; target: string; input: unknown };
  assert.deepEqual({ agentId: record.agentId, target: record.target, input: record.input }, { agentId: "dam-guide", target: "dam-square", input: { by: "09:30" } });

  assert.equal((await post({ agentId: "dam-guide", affordance: "teleport" })).status, 403);
  assert.equal((await post({ agentId: "nobody", affordance: "go" })).status, 403);
  assert.equal((await post({ affordance: "go" })).status, 400);
  assert.equal((await readdir(path.join(root, ".noopolis", "world-acts"))).length, 1);
  assert.equal((await fetch(new URL("api/live-run/world-act", url), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 401);
});

test("a sealed run folder replays by tick from its recorded world frames with no run process", async (t) => {
  const root = await tempFolder(t);
  const sealedDir = path.join(root, ".noopolis", "runs", "sealed-1");
  await mkdir(path.join(sealedDir, "raw"), { recursive: true });
  await writeFile(path.join(sealedDir, "manifest.json"), "{}");
  const recorded = [0, 1, 2, 5, 9].map((tick) => ({ tick, agents: [{ id: "dam-guide", x: tick * 2 }] }));
  await writeFile(path.join(sealedDir, WORLD_FRAMES_RELATIVE_PATH), recorded.map((f) => formatWorldFrameLine(f.tick, f)).join(""));
  await mkdir(path.join(root, ".noopolis", "runs", "unsealed"), { recursive: true });
  await mkdir(path.join(root, ".noopolis", "runs", "sealed-empty"), { recursive: true });
  await writeFile(path.join(root, ".noopolis", "runs", "sealed-empty", "manifest.json"), "{}");

  const { server, url, token } = await startNoopolis({ folder: root, port: 0, liveRunProbes: stubProbes() });
  t.onTestFinished(() => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }));
  const get = async (rel: string) => fetch(new URL(rel, url), { headers: { "X-Noopolis-Token": token } });

  const list = await (await get("api/live-run/replay/runs")).json() as { runs: { id: string; frames: { count: number; firstTick: number; lastTick: number } | null }[] };
  assert.deepEqual(list.runs, [
    { id: "sealed-empty", frames: null },
    { id: "sealed-1", frames: { count: 5, firstTick: 0, lastTick: 9 } },
  ]);
  for (const f of recorded) {
    const res = await get(`api/live-run/replay/frame?run=sealed-1&tick=${f.tick}`);
    assert.deepEqual(await res.json(), { tick: f.tick, frame: f });
  }
  const between = await (await get("api/live-run/replay/frame?run=sealed-1&tick=4")).json() as { tick: number };
  assert.equal(between.tick, 2, "a tick between records shows the one before it");
  assert.equal((await get("api/live-run/replay/frame?run=../etc&tick=0")).status, 400);
  assert.equal((await get("api/live-run/replay/frame?run=unsealed&tick=0")).status, 404);
  assert.equal((await get("api/live-run/replay/frame?run=sealed-empty&tick=0")).status, 404);
  assert.equal((await get("api/live-run/replay/frame?run=sealed-1&tick=-1")).status, 400);
  assert.equal((await fetch(new URL("api/live-run/replay/runs", url))).status, 401);
});
