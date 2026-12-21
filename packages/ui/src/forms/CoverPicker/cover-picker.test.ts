// The cover picker's search and arrow-key moves.
import assert from "node:assert/strict";
import { test } from "vitest";
import { filterGroups, nextTile, type CoverPickerGroup } from "./cover-picker.ts";

const groups: CoverPickerGroup<string>[] = [
  { id: "blank", label: "Start blank", options: [{ id: "", label: "Empty town", detail: "Fill it lot by lot" }] },
  { id: "cities", label: "Real cities", options: [
    { id: "amsterdam", label: "Amsterdam" }, { id: "evian", label: "Évian-les-Bains" }, { id: "rome", label: "Imperial Rome", keywords: "ancient" },
  ] },
];

test("search keeps options whose words all match, ignoring case and accents, and drops empty groups", () => {
  assert.deepEqual(filterGroups(groups, "").map((g) => g.id), ["blank", "cities"]);
  assert.deepEqual(filterGroups(groups, "evian").flatMap((g) => g.options.map((o) => o.id)), ["evian"]);
  assert.deepEqual(filterGroups(groups, "ANCIENT").flatMap((g) => g.options.map((o) => o.id)), ["rome"]);
  assert.deepEqual(filterGroups(groups, "real cities am").flatMap((g) => g.options.map((o) => o.id)), ["amsterdam"]);
  assert.deepEqual(filterGroups(groups, "lot town").map((g) => g.id), ["blank"]);
  assert.deepEqual(filterGroups(groups, "nowhere"), []);
});

test("arrow keys step along the order and to the nearest tile in the next or previous row", () => {
  // Two rows of three, then a lone tile in a new group.
  const boxes = [
    { left: 0, top: 0 }, { left: 100, top: 0 }, { left: 200, top: 0 },
    { left: 0, top: 80 }, { left: 100, top: 80 }, { left: 200, top: 80 },
    { left: 0, top: 200 },
  ];
  assert.equal(nextTile(boxes, 1, "ArrowRight"), 2);
  assert.equal(nextTile(boxes, 2, "ArrowRight"), 3);
  assert.equal(nextTile(boxes, 0, "ArrowLeft"), -1);
  assert.equal(nextTile(boxes, 1, "ArrowDown"), 4);
  assert.equal(nextTile(boxes, 5, "ArrowDown"), 6);
  assert.equal(nextTile(boxes, 6, "ArrowUp"), 3);
  assert.equal(nextTile(boxes, 1, "ArrowUp"), -1);
  assert.equal(nextTile(boxes, 4, "End"), 6);
  assert.equal(nextTile(boxes, 4, "Home"), 0);
  assert.equal(nextTile(boxes, 4, "Enter"), -1);
});
