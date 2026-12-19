// Guard: every documented floor has its attested kind, and the rest follow the room's use and the house's means.
// On the base every room of every house had one terracotta floor, so these fail there.
import assert from "node:assert/strict";
import { test } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { floorOf, floorRecords, floorTier, houseFloors } from "./pompeii-floors.ts";
import { pompeiiHouse, type PompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiHouseMesh } from "./pompeii-house-kit.ts";

const plans = cityMap("pompeii").buildings.flatMap((b) => { const plan = pompeiiHouse(b); return plan ? [plan] : []; });
const plan = (id: string): PompeiiHouse => {
  const found = plans.find((p) => p.id === id);
  assert.ok(found, id);
  return found;
};

test("each documented floor takes the kind Mau gives it, in the room the plan numbers", () => {
  assert.ok(floorRecords.length >= 10);
  for (const record of floorRecords) {
    const house = plan(record.plot), room = house.rooms.find((r) => r.id === record.room);
    assert.ok(room, record.plot + "/" + record.room);
    assert.equal(floorOf(house, room)?.kind, record.kind, record.context);
    assert.match(record.source, /Mau 1899, ch\. [IVXL]+/);
    assert.ok(record.uncertainty && record.object && record.surviving && record.repairs);
  }
  const faun = plan("r6-i12-p2"), kind = (room: string) => floorOf(faun, faun.rooms.find((r) => r.id === room)!)?.kind;
  assert.deepEqual([kind("26"), kind("27"), kind("33"), kind("37")], ["sectile", "tessellated", "tessellated", "mosaic"]);
  assert.equal(floorOf(faun, faun.rooms.find((r) => r.id === "27")!)?.slate, true, "the Faun atrium is dark slate");
  const poet = plan("r6-i8-p5");
  assert.equal(floorOf(poet, poet.rooms.find((r) => r.id === "1")!)?.record?.object.includes("cave canem"), true);
});

test("floors follow use and means: signinum in a modest atrium, earth in shops and service rooms, mosaic only in rich dining rooms", () => {
  assert.equal(floorTier(plan("r6-i12-p2")), "grand");
  const modest = plans.find((p) => floorTier(p) === "modest" && !p.special);
  assert.ok(modest, "a modest atrium house exists");
  for (const room of modest.rooms) {
    if (room.use === "atrium") assert.equal(floorOf(modest, room)?.kind, "signinum");
    if (room.use === "taberna" || room.use === "store") assert.equal(floorOf(modest, room)?.kind, "earth");
  }
  const kinds = new Set<string>();
  for (const p of plans) for (const room of p.rooms) {
    const floor = floorOf(p, room);
    if (!floor) continue;
    kinds.add(floor.kind);
    if (floorTier(p) !== "grand" && floorTier(p) !== "rich" && !floor.record) assert.notEqual(floor.kind, "mosaic", p.id + "/" + room.id);
    if (room.use === "taberna" || room.use === "shop") assert.equal(floor.kind, "earth", p.id + "/" + room.id);
  }
  assert.deepEqual([...kinds].sort(), ["earth", "mosaic", "sectile", "signinum", "tessellated"]);
});

test("the house kit draws these floors, one finish per room", () => {
  const faun = plan("r6-i12-p2"), floors = houseFloors(faun), mesh = pompeiiHouseMesh(faun, true);
  assert.ok(Object.keys(floors).length >= faun.rooms.filter((r) => !r.upper && r.use !== "garden").length);
  for (const room of ["26", "27", "33", "37"]) assert.ok(mesh.owners.get(faun.id + "/" + room + "/floor")?.faces.length, room);
});
