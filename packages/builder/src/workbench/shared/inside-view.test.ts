import { describe, expect, it } from "vitest";
import { insideTrail, moveInside, type InsideUi } from "./inside-view.ts";

const names: Record<string, string> = { mara: "Mara", julian: "Julián" };
const trail = (ui: InsideUi): string[] => ui.inside ? insideTrail(ui.inside, (id) => names[id] ?? id, (_agent, part) => part[0]!.toUpperCase() + part.slice(1)).map((step) => step.label) : ["World"];

describe("inside the head", () => {
  it("enters a head, drills into a part, and steps back out one level at a time", () => {
    const ui: InsideUi = { selected: "flat", inspectorOpen: false };
    moveInside(ui, "enter:mara");
    expect(ui).toMatchObject({ selected: "mara", inspectorOpen: true });
    expect(trail(ui)).toEqual(["World", "Mara"]);
    moveInside(ui, "part:mara/shadow");
    expect(trail(ui)).toEqual(["World", "Mara", "Shadow"]);
    moveInside(ui, "back");
    expect(trail(ui)).toEqual(["World", "Mara"]);
    moveInside(ui, "back");
    expect(ui.inside).toBeNull();
    expect(ui.selected).toBe("mara");
  });

  it("opens a second head beside the first, drills into either, and closes one", () => {
    const ui: InsideUi = {};
    moveInside(ui, "enter:mara");
    moveInside(ui, "pair:julian");
    moveInside(ui, "pair:julian");
    expect(ui.inside?.heads).toEqual(["mara", "julian"]);
    expect(trail(ui)).toEqual(["World", "Mara & Julián"]);
    moveInside(ui, "part:julian/anima");
    expect(trail(ui)).toEqual(["World", "Mara & Julián", "Anima"]);
    moveInside(ui, "head:julian");
    expect(ui.inside).toEqual({ heads: ["mara", "julian"] });
    moveInside(ui, "unpair:mara");
    expect(ui).toMatchObject({ inside: { heads: ["julian"] }, selected: "julian" });
    moveInside(ui, "world");
    expect(ui.inside).toBeNull();
  });

  it("ignores moves made from the world, except entering", () => {
    const ui: InsideUi = {};
    for (const move of ["back", "part:mara/shadow", "pair:julian", "world"]) moveInside(ui, move);
    expect(ui.inside).toBeUndefined();
  });

  it("gives each breadcrumb the move back to it", () => {
    expect(insideTrail({ heads: ["mara"], part: { agent: "mara", part: "shadow" } }, (id) => id, (_a, part) => part))
      .toEqual([{ label: "World", move: "world" }, { label: "mara", move: "head:mara" }, { label: "shadow" }]);
  });
});
