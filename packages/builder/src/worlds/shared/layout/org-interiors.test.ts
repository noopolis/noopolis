import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamGrid, amsterdamJordaan, registryWorld } from "../../../simulation/catalog/index.ts";
import { cityLayout, floorPlan } from "./city-layout.ts";
import { interiorMesh } from "./city-interiors.ts";
import { anchorsOnly } from "./city-solids.ts";
import {
  ORG_ROOM_TYPES,
  furnishOrgRoom,
  isOrgRoomType,
  orgFloorColor,
  orgSpecializedRooms,
  orgSpecialtyRoom,
} from "./org-interiors.ts";
import { citySolids } from "./city-solids.ts";
import type { CityPlace, FloorPlan } from "./city-layout.ts";
import type { InteriorPlace } from "./interior-types.ts";
import { must } from "./layout-test-support.ts";

const planOf = (place: CityPlace): FloorPlan => place.plan as FloorPlan;

test("orgSpecialtyRoom assigns ops room to technical/production orgs and reception to client-facing orgs", () => {
  assert.deepEqual(orgSpecialtyRoom("press", "Print works"), { type: "ops", name: "Ops room" });
  assert.deepEqual(orgSpecialtyRoom("workshop", "Repair Works"), { type: "ops", name: "Ops room" });
  assert.deepEqual(orgSpecialtyRoom("depot", "GVB Dispatch"), { type: "ops", name: "Ops room" });
  assert.deepEqual(orgSpecialtyRoom("office", "Copy desk"), { type: "reception", name: "Reception" });
  assert.deepEqual(orgSpecialtyRoom("market", "Noordermarkt"), { type: "reception", name: "Reception" });
  assert.deepEqual(orgSpecialtyRoom("library", "Plantage Library"), { type: "reception", name: "Reception" });
});

test("multi-agent orgs get meeting, breakroom and specialty rooms while single-agent orgs skip meeting room", () => {
  const pressShift = registryWorld("organization/press-shift");
  const layout = cityLayout(pressShift);
  const copyDesk = must(layout.places.get("desk"));
  const printWorks = must(layout.places.get("press"));

  assert.deepEqual(
    planOf(copyDesk).rooms.map((r) => r.type),
    ["office", "breakroom", "reception"],
  );
  assert.deepEqual(
    planOf(printWorks).rooms.map((r) => r.type),
    ["office", "breakroom", "ops"],
  );

  const city = amsterdamGrid(20);
  const cityGrid = cityLayout(city);
  const zeedijkPress = must(cityGrid.places.get("zeedijk-press"));
  const floor0Types = planOf(zeedijkPress).floors[0]?.map((r) => r.type) ?? [];
  assert.ok(floor0Types.includes("meeting"), "multi-agent org gets a meeting room");
  assert.ok(floor0Types.includes("breakroom"), "multi-agent org gets a break room");
  assert.ok(floor0Types.includes("ops"), "press org gets an ops room");

  const market = [...cityGrid.places.values()].find((p) => p.kind === "office" && p.use === "market");
  assert.ok(market, "Amsterdam grid includes a market org");
  const marketTypes = planOf(market).floors[0]?.map((r) => r.type) ?? [];
  assert.ok(marketTypes.includes("meeting"));
  assert.ok(marketTypes.includes("breakroom"));
  assert.ok(marketTypes.includes("reception"));
});

test("non-office places, visitor venues, roman buildings and empty offices skip specialized org rooms", () => {
  const dummyMembers = [{ id: "a" }, { id: "b" }];
  assert.deepEqual(orgSpecializedRooms({ kind: "house", members: dummyMembers }), []);
  assert.deepEqual(orgSpecializedRooms({ kind: "school", members: dummyMembers }), []);
  assert.deepEqual(orgSpecializedRooms({ kind: "office", use: "cafe", members: dummyMembers }), []);
  assert.deepEqual(orgSpecializedRooms({ kind: "office", use: "mall", members: dummyMembers }), []);
  assert.deepEqual(orgSpecializedRooms({ kind: "office", use: "office", cityArchitecture: "roman", members: dummyMembers }), []);
  assert.deepEqual(orgSpecializedRooms({ kind: "office", use: "office", members: [] }), []);
});

test("every specialized org room type renders 3D solids and preserves anchorsOnly zero-face invariant", () => {
  for (const type of ORG_ROOM_TYPES) {
    assert.ok(isOrgRoomType(type));
    assert.ok(orgFloorColor(type), `floor color exists for ${type}`);
    const solids = citySolids();
    assert.equal(furnishOrgRoom(solids, type, 0, 0, -3.15), true);
    assert.ok(solids.faces.length > 20, `${type} emits furniture faces`);
    assert.equal(furnishOrgRoom(anchorsOnly, type, 0, 0, -3.15), true);
    assert.equal(anchorsOnly.faces.length, 0);
  }
  assert.equal(furnishOrgRoom(citySolids(), "office", 0, 0, -3.15), false);

  const slice = amsterdamJordaan({ layout: "city" });
  const layout = cityLayout(slice);
  const office = must(layout.places.get("brouwersgracht-fietsen"));
  const rendered = interiorMesh(office as unknown as InteriorPlace, 0);
  const anchors = interiorMesh(office as unknown as InteriorPlace, 0, false, anchorsOnly);
  assert.ok(rendered.mesh.faces.length > 100);
  assert.equal(anchors.mesh.faces.length, 0);
  assert.deepEqual(anchors.labels, rendered.labels);
  const labelNames = rendered.labels.map((l) => l.name);
  assert.ok(labelNames.includes("Meeting room"));
  assert.ok(labelNames.includes("Break room"));
  assert.ok(labelNames.includes("Ops room"));
});

test("floorPlan keeps desk counts equal to member count even with specialized rooms", () => {
  const people = amsterdamGrid(3).people.slice(0, 3);
  const plan = floorPlan({ kind: "office", use: "office", name: "Civic Bureau", members: people }, []);
  assert.equal(plan.desks, 3);
  assert.equal(plan.floors.length, 1);
  assert.deepEqual(
    plan.rooms.map((r) => r.type),
    ["office", "meeting", "breakroom", "reception"],
  );
});
