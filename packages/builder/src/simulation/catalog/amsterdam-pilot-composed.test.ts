import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { test } from "vitest";
import { setAgentMind, validateSociety, type Society } from "@noopolis/model";
import { projectFiles } from "../export/index.ts";
import { amsterdamPilotSociety } from "./amsterdam-pilot.ts";

const simfileRoot = process.env.SIMFILE_PACKAGE_ROOT;
// A composed run drives LLM agents, so the guide (a mechanical NPC as shipped) is made one, as the Mind tab does.
const promoted = (society: Society): Society => {
  for (const person of society.people) setAgentMind(person, { body: "llm" });
  return society;
};
const files = projectFiles(promoted(validateSociety(amsterdamPilotSociety())));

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

// Two agents, listed in each order. The second sorts before the pilot's, which an export must not depend on.
const twoAgents = (reversed: boolean) => {
  const society = amsterdamPilotSociety();
  const guide = society.people[0]!;
  const asker = { ...structuredClone(guide), id: "dam-asker", name: "Dam asker" };
  society.people = reversed ? [asker, guide] : [guide, asker];
  const room = (society.teams[1] as { networks: { rooms: { members: string[] }[] }[] }).networks[0]!.rooms[0]!;
  room.members = ["dam-guide", "dam-asker"];
  return projectFiles(promoted(validateSociety(society)));
};

test("a two-person export names its composed participants in the same order however they were listed", () => {
  const meta = [false, true].map((reversed) => JSON.parse(String(twoAgents(reversed)["composed/run-meta.json"])) as {
    participants: { actor: string }[] });
  assert.deepEqual(meta[0]!.participants, meta[1]!.participants);
  assert.deepEqual(meta[0]!.participants.map(({ actor }) => actor), ["dam-asker", "dam-guide"]);
});

test.skipIf(simfileRoot === undefined)("simfile prepares a two-agent world however the people were listed", async () => {
  const root = simfileRoot as string;
  const load = (name: string): Promise<Record<string, (...args: never[]) => unknown>> =>
    import(pathToFileURL(path.join(root, name)).href) as Promise<Record<string, (...args: never[]) => unknown>>;
  const { parseSimfileSource } = await load("dist/schema/index.js");
  const { loadComposedProjectBinding } = await load("dist/cli/composedProjectPreflight.js");
  for (const reversed of [false, true]) {
    const dir = await mkdtemp(path.join(tmpdir(), "noopolis-composed-two-"));
    try {
      const exported = twoAgents(reversed);
      for (const [name, text] of Object.entries(exported)) {
        if (typeof text !== "string") continue;
        await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
        await writeFile(path.join(dir, name), text);
      }
      const simfilePath = path.join(dir, "Simfile");
      const parsed = (parseSimfileSource as (text: string, options: { path: string }) => { simfile: unknown })(
        String(exported.Simfile), { path: simfilePath });
      const binding = await (loadComposedProjectBinding as (file: string, simfile: unknown) => Promise<{
        prepareComposedProject: (input: Record<string, unknown>) => Promise<{ world_members: unknown[] }> }>)(
        simfilePath, parsed.simfile);
      const prepared = await binding.prepareComposedProject({
        base_image_config_digest: `sha256:${"0".repeat(64)}`,
        evidence_root: "/var/lib/simfile/evidence",
        internal_port: 4070,
        organization_container_name: "simfile-org-test",
        platform: { architecture: "arm64", os: "linux" },
        run_id: "two-agent-order",
        secret_root: "/run/spawnfile-secrets",
        seed: "1",
        simfile_path: simfilePath,
        spawnfile_path: path.join(dir, "Spawnfile"),
      });
      assert.equal(prepared.world_members.length, 2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}, 120_000);
