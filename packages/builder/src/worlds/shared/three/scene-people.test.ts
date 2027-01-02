import { expect, it, vi } from "vitest";
import { loadCharacterFile } from "#person-characters";
import { scenePeople } from "./scene-people.ts";
import type { BodyInstance } from "./scene-frame.ts";

vi.mock("#person-characters", () => ({ loadCharacterFile: vi.fn(async () => undefined) }));

it("uses the current room when the character module arrives and resumes on leaving", async () => {
  const people = scenePeople(async () => undefined, {});
  const items = ["mara", "julian"].map(id => ({ character: { id, character: "almagro/" + id } })) as BodyInstance[];
  try {
    people.begin(true);
    expect(people.others(items)).toBe(items);
    people.begin(true, true);
    await vi.dynamicImportSettled();
    expect(people.others(items)).toBe(items);
    expect(loadCharacterFile).not.toHaveBeenCalled();
    people.begin(true, false);
    expect(people.others(items)).toBe(items);
    expect(vi.mocked(loadCharacterFile).mock.calls.flat()).toEqual(["almagro/mara", "almagro/julian"]);
    await vi.dynamicImportSettled();
  } finally { people.dispose(); }
});
