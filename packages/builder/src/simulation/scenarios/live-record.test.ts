import { test, afterAll } from "vitest";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { validateSociety } from "@noopolis/model";
import { registryWorld } from "../catalog/index.ts";
import { projectFiles, liveChecks } from "../export/index.ts";
import { sessionInput } from "../live/live-input.ts";
import { runRecordBundle } from "../live/live-record.ts";
import type { LiveSession } from "../live/live-runtime.ts";
import type { SessionInput } from "../live/live-types.ts";

interface Engine { createSession(input: SessionInput, wasmCore?: boolean, record?: boolean): LiveSession }

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-record-test-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const moduleFile = path.join(dir, "engine.mjs");
await writeFile(moduleFile, String(liveChecks('{"ticks":30,"world":"Simfile"}')["preview/engine.mjs"]));
const { createSession } = (await import(pathToFileURL(moduleFile).href)) as Engine;

test("a recorded session writes the Simfile run record and the inputs that write it again", () => {
  const input = sessionInput(projectFiles(validateSociety(registryWorld("organization/press-shift"))));
  const session = createSession(input, true, true);
  const acts: unknown[] = [];
  for (let tick = 0; tick < input.settings.ticks; tick++) acts.push(...session.step().actions);
  const files = runRecordBundle(input, session.runRecord(), acts);
  const byPath = new Map(files.map((file) => [file.path, file.chunks.join("")]));
  for (const name of ["ledger.jsonl", "manifest.yaml", "report.json", "telemetry.json", "viewer-extensions.json", "viewer-trace.json"]) assert.ok(byPath.has("world/" + name), name);
  assert.equal(byPath.get("world-input/Simfile"), input.world);
  assert.ok(acts.length > 0, "the newsroom's organization acts on the world");
  assert.deepEqual(JSON.parse(byPath.get("world-input/acts.json") ?? ""), acts);
  const manifest = parse(byPath.get("world/manifest.yaml") ?? "") as { source: { path: string; sha256: string }; run_id: string; ticks: number };
  assert.deepEqual(manifest.source, { path: "Simfile", sha256: createHash("sha256").update(input.world).digest("hex") });
  assert.equal(manifest.ticks, input.settings.ticks);
});

test("only a session opened to record has a record", () => {
  const input = sessionInput(projectFiles(validateSociety(registryWorld("organization/press-shift"))));
  const session = createSession(input);
  while (!session.done) session.step();
  assert.throws(() => session.runRecord(), /record: true/);
});
