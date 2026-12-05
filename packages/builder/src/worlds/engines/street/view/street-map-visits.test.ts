import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamMap } from "../layout/amsterdam-map-data.ts";
import { mapVisits } from "../layout/amsterdam-map-visit.ts";
import type { DrawnStreetScene } from "../three/street-drawing.ts";
import { streetMapVisits } from "./street-map-visits.ts";

// Two map buildings the view points at in one frame (one closing, one opening) both stay open, so neither is rebuilt
// every frame and the closing cutaway keeps its shell.
test("buildings stay open while the view points at them and close once it leaves", () => {
  const map = amsterdamMap(), source = mapVisits(map, new Set());
  const [a, b] = map.buildings.filter((building) => !building.outline && building.partOf === undefined && building.top > 4).slice(0, 2)
    .map((building) => "map/" + building.index);
  const closed: string[] = [];
  const visits = streetMapVisits({ visits: source } as DrawnStreetScene, (id) => closed.push(id));
  const first = visits.get(a), second = visits.get(b);
  assert.ok(first && second);
  assert.equal(visits.get(a), first, "the first stays open while the second opens");
  const owners = visits.owners({ owners: new Map() });
  assert.ok(owners.owners.get(a!) && owners.owners.get(b!));
  visits.keep(b);
  assert.deepEqual(closed, [a]);
  assert.equal(owners.owners.get(a!), undefined);
  assert.ok(owners.owners.get(b!));
});
