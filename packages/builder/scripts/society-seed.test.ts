import { describe, expect, it } from "vitest";
import { memoryEntries } from "@noopolis/model";
import { profilePresets } from "../src/simulation/catalog/index.ts";
import { loadMindModule } from "./mind-payload.ts";
import { editMemory, listMemories } from "./society-memory.ts";
import { societyModule } from "./society-payload.ts";
import { pageMarks, plantSeed } from "./society-seed.ts";

const library = {};
const texts = async (mind: ReturnType<typeof societyModule>, agent: string): Promise<string[]> =>
  (await listMemories(mind, agent)).map((memory) => memory.text).sort();

describe("starting memory", () => {
  it("lands in the agent's Mneme bank once, one memory per point, and leaves later edits alone", async () => {
    const mind = societyModule({ ...await loadMindModule() });
    const seed = profilePresets(library, "memory").find((preset) => preset.id === "night-shift-nurse")?.text ?? "";
    const points = memoryEntries(seed);
    expect(points).toHaveLength(4);
    const marks = pageMarks();

    expect(await texts(mind, "nurse-ada")).toEqual([]);
    expect(await plantSeed(mind, "nurse-ada", seed, marks)).toBe(4);
    expect(await texts(mind, "nurse-ada")).toEqual([...points].sort());

    // A second run plants nothing, and an edit made in the profile since stays as edited.
    const [first] = await listMemories(mind, "nurse-ada");
    if (!first) throw Error("No memory to edit.");
    await editMemory(mind, "nurse-ada", first.id, "I swapped to day shifts in March.");
    expect(await plantSeed(mind, "nurse-ada", seed, marks)).toBe(0);
    const kept = await texts(mind, "nurse-ada");
    expect(kept).toContain("I swapped to day shifts in March.");
    expect(kept).not.toContain(first.text);
    expect(kept).toHaveLength(4);

    // A new starting memory adds only the points the bank does not hold yet.
    expect(await plantSeed(mind, "nurse-ada", seed + "- I keep a spare umbrella in my locker.\n", marks)).toBe(2);
    expect(await texts(mind, "nurse-ada")).toContain("I keep a spare umbrella in my locker.");
  });
});
