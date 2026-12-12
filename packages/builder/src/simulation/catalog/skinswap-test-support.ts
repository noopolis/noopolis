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

// Every project dressed in every other skin on its engine, in registry order.
export function skinSwapPairs(): { ref: string; skin: string }[] {
  return skinSwapProjects.flatMap((ref) => {
    const own = skins.get(chosenSkin(validateSociety(registryDocument(ref))));
    assert.ok(own, ref + " names its skin");
    return skins.all.filter((skin) => skin.engine === own.engine && skin.id !== own.id).map((skin) => ({ ref, skin: skin.id }));
  });
}

// Keep three consecutive comparisons on one worker. They can reuse a baseline
// while large cities still spread across several workers.
export function skinSwapBatches(pairs: ReturnType<typeof skinSwapPairs>): (typeof pairs)[] {
  const batches = Array.from({ length: SKIN_SWAP_SHARDS }, (): typeof pairs => []);
  for (const [index, pair] of pairs.entries()) batches[Math.floor(index / 3) % SKIN_SWAP_SHARDS]!.push(pair);
  return batches;
}

export function checkSkin(ref: string, skin: string, own: Map<string, Record<string, string>>): void {
  const project = validateSociety(registryDocument(ref));
  if (!own.has(ref)) own.set(ref, projectText(compileProject(project, liveSessionFiles)));
  const dressed = structuredClone(project);
  setSkin(dressed, dressed, skin);
  assert.deepEqual(projectText(compileProject(dressed, liveSessionFiles)), own.get(ref), ref + " dressed as " + skin);
}

export function skinSwapShard(shard: number): void {
  test(`every registry project compiles byte-identical in every other skin on the same engine (shard ${shard + 1} of ${SKIN_SWAP_SHARDS})`, async () => {
    const mine = skinSwapBatches(skinSwapPairs())[shard]!;
    assert.ok(mine.length > 0, "the shard has pairs to check");
    const own = new Map<string, Record<string, string>>();
    for (const { ref, skin } of mine) {
      // Yield once per pair so the worker answers the runner's progress calls past vitest's 60 s RPC timeout.
      await yieldToWorker();
      checkSkin(ref, skin, own);
    }
  }, 600_000);
}
