import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { projectFiles } from "../export/index.ts";
import { amsterdamPilotSociety } from "./amsterdam-pilot.ts";

const simfileRoot = process.env.SIMFILE_PACKAGE_ROOT;
const files = projectFiles(validateSociety(amsterdamPilotSociety()));

test("the exported Dam pilot Simfile declares its composed world sidecar", () => {
  const simfile = parse(String(files.Simfile)) as Record<string, unknown>;
  assert.deepEqual(simfile.world_sidecar, {
    binding: "./composed/binding.mjs",
    composer: "./composed/world/composer.mjs",
  });
  assert.equal(simfile.spawnfile, "./Spawnfile");
  assert.deepEqual(simfile.dynamics, {
    module: "./composed/world/provider.mjs",
    config: { participants: ["dam-guide"] },
  });
  assert.deepEqual(simfile.actors, {
    "dam-guide": { policy: "agent", entity: "entity:dam-guide", senses: ["sense:world"] },
  });
  assert.deepEqual(simfile.world, { id: "amsterdam-pilot" });
  for (const name of ["binding", "binding-world", "stage"]) assert.equal(typeof files[`composed/${name}.mjs`], "string");
  for (const name of ["composer", "evidence", "provider", "surface"]) {
    assert.equal(typeof files[`composed/world/${name}.mjs`], "string");
  }
});

test("the composed run meta names each person's canonical member and the live session's last tick", () => {
  const meta = JSON.parse(String(files["composed/run-meta.json"])) as Record<string, unknown>;
  const session = JSON.parse(String(files["live-session.json"])) as { ticks: number };
  assert.deepEqual(meta.participants, [{ actor: "dam-guide", member: "centrum.home-damrak.dam-guide" }]);
  assert.equal(meta.terminalTick, session.ticks);
});

test("the composed binding carries no absolute path", () => {
  for (const [name, text] of Object.entries(files)) {
    if (!name.startsWith("composed/")) continue;
    assert.doesNotMatch(String(text), /\/Users\/|\/private\/tmp|\/home\//u, name);
  }
});

test("the recorded world checkpoint omits the ledger secret so sealed evidence replays secret-free", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-composed-evidence-"));
  try {
    await writeFile(path.join(dir, "evidence.mjs"), String(files["composed/world/evidence.mjs"]));
    const { checkpointBytes } = await import(pathToFileURL(path.join(dir, "evidence.mjs")).href) as {
      checkpointBytes: (checkpoint: unknown) => Uint8Array };
    const checkpoint = { action_result_ledger: { issuer: "a".repeat(32), secret: "b".repeat(64) },
      dynamics: { next_tick: 0 }, version: "simfile.world-checkpoint.v1" };
    const recorded = JSON.parse(new TextDecoder().decode(checkpointBytes(checkpoint))) as Record<string, unknown>;
    assert.deepEqual(recorded.action_result_ledger, { issuer: "a".repeat(32) });
    assert.deepEqual(recorded.dynamics, { next_tick: 0 });
    assert.equal(checkpoint.action_result_ledger.secret.length, 64, "the live checkpoint is not mutated");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test.skipIf(simfileRoot === undefined)("simfile loads the exported composed project binding", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-composed-load-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      if (typeof text !== "string" || !(name === "Simfile" || name.startsWith("composed/"))) continue;
      await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
      await writeFile(path.join(dir, name), text);
    }
    const root = simfileRoot as string;
    const load = (name: string): Promise<Record<string, (...args: never[]) => unknown>> =>
      import(pathToFileURL(path.join(root, name)).href) as Promise<Record<string, (...args: never[]) => unknown>>;
    const { parseSimfileSource } = await load("dist/schema/index.js");
    const { loadComposedProjectBinding } = await load("dist/cli/composedProjectPreflight.js");
    const simfilePath = path.join(dir, "Simfile");
    const parsed = (parseSimfileSource as (text: string, options: { path: string }) => { simfile: { world_sidecar?: unknown } })(
      String(files.Simfile), { path: simfilePath });
    assert.ok(parsed.simfile.world_sidecar);
    const binding = await (loadComposedProjectBinding as (file: string, simfile: unknown) => Promise<{ version: string }>)(
      simfilePath, parsed.simfile);
    assert.equal(binding.version, "simfile.composed-project-binding.v1");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
