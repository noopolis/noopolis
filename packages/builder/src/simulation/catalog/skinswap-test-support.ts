// A skin is looks only: every registry project compiles byte-identical in every other skin on its engine. Each
// project's live session takes one to seven seconds to compile, a dozen times over for the skins of the street engine,
// so the matrix of project and skin pairs is split into shards (`skins-swap-<n>.test.ts`) that run on their own
// workers. Together they check every pair.
import { test } from "vitest";
import assert from "node:assert/strict";
import { setImmediate as yieldToWorker } from "node:timers/promises";
import { chosenSkin, compileProject, entryRef, parseRegistryIndex, registrySkinCatalog, setSkin, validateSociety, type ProjectFiles } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };
import { liveSessionFiles } from "../live/index.ts";
import { registryDocument } from "./projects.ts";

export const SKIN_SWAP_SHARDS = 8;

const { entries } = parseRegistryIndex(registry);
const skins = registrySkinCatalog(registry);
// Every registry entry that compiles to a project, in registry order.
export const skinSwapProjects = entries.filter((entry) => entry.kind !== "behavior" && entry.kind !== "layout" && entry.kind !== "blueprint" && entry.kind !== "population").map((entry) => entryRef(entry));
export const projectText = (files: ProjectFiles): Record<string, string> => Object.fromEntries(Object.entries(files).map(([k, v]) => [k, String(v)]));

// Every project dressed in every other skin on its engine, in registry order. A pair, not a project, is the unit a
// shard takes, so the few large cities spread across all shards instead of piling into one.
function skinSwapPairs(): { ref: string; skin: string }[] {
  return skinSwapProjects.flatMap((ref) => {
    const own = skins.get(chosenSkin(validateSociety(registryDocument(ref))));
    assert.ok(own, ref + " names its skin");
    return skins.all.filter((skin) => skin.engine === own.engine && skin.id !== own.id).map((skin) => ({ ref, skin: skin.id }));
  });
}

// Registers the test for one shard: the pairs whose position is `shard` modulo the shard count.
export function skinSwapShard(shard: number): void {
  test(`every registry project compiles byte-identical in every other skin on the same engine (shard ${shard + 1} of ${SKIN_SWAP_SHARDS})`, async () => {
    const mine = skinSwapPairs().filter((_, index) => index % SKIN_SWAP_SHARDS === shard);
    assert.ok(mine.length > 0, "the shard has pairs to check");
    const own = new Map<string, Record<string, string>>();
    for (const { ref, skin } of mine) {
      // Yield once per pair so the worker answers the runner's progress calls past vitest's 60 s RPC timeout.
      await yieldToWorker();
      const project = validateSociety(registryDocument(ref));
      if (!own.has(ref)) own.set(ref, projectText(compileProject(project, liveSessionFiles)));
      const dressed = structuredClone(project);
      setSkin(dressed, dressed, skin);
      assert.deepEqual(projectText(compileProject(dressed, liveSessionFiles)), own.get(ref), ref + " dressed as " + skin);
    }
    // A whole-registry run, nightly only: a shard takes 230 to 290 s alone and more beside other heavy files.
  }, 600_000);
}
