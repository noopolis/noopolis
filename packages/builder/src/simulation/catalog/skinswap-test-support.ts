// A skin is looks only: every registry project compiles byte-identical in every other skin on its engine. Each
// project's live session takes about a second to compile, a dozen times over for the skins of the street engine,
// so the matrix is split into shards (`skins-swap-<n>.test.ts`) that run on their own workers. Together they
// check every pair.
import { test } from "vitest";
import assert from "node:assert/strict";
import { setImmediate as yieldToWorker } from "node:timers/promises";
import { chosenSkin, compileProject, entryRef, parseRegistryIndex, registrySkinCatalog, setSkin, validateSociety, type ProjectFiles } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };
import { liveSessionFiles } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

export const SKIN_SWAP_SHARDS = 4;

const { entries } = parseRegistryIndex(registry);
const skins = registrySkinCatalog(registry);
// Every registry entry that compiles to a project, in registry order.
export const skinSwapProjects = entries.filter((entry) => entry.kind !== "behavior" && entry.kind !== "layout" && entry.kind !== "blueprint" && entry.kind !== "population").map((entry) => entryRef(entry));
export const projectText = (files: ProjectFiles): Record<string, string> => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, String(v)]));

// Registers the test for one shard: the projects whose registry position is `shard` modulo the shard count.
export function skinSwapShard(shard: number): void {
  const mine = skinSwapProjects.filter((_, index) => index % SKIN_SWAP_SHARDS === shard);
  test(`every registry project compiles byte-identical in every other skin on the same engine (shard ${shard + 1} of ${SKIN_SWAP_SHARDS})`, async () => {
    assert.ok(mine.length > 0, "the shard has projects to check");
    for (const ref of mine) {
      // Yield once per project so the worker answers the runner's progress calls past vitest's 60 s RPC timeout.
      await yieldToWorker();
      const project = validateSociety(registryDocument(ref));
      const own = skins.get(chosenSkin(project));
      assert.ok(own, ref + " names its skin");
      const before = projectText(compileProject(project, liveSessionFiles));
      for (const other of skins.all.filter((skin) => skin.engine === own.engine && skin.id !== own.id)) {
        const dressed = structuredClone(project);
        setSkin(dressed, dressed, other.id);
        assert.deepEqual(projectText(compileProject(dressed, liveSessionFiles)), before, ref + " dressed as " + other.id);
      }
    }
  }, 300_000);
}
