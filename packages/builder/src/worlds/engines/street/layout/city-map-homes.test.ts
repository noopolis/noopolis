import assert from "node:assert/strict";
import { test } from "vitest";
import { amsterdamSociety } from "../../../../simulation/catalog/amsterdam-society.ts";
import { floorInWorld } from "../../../shared/layout/city-floors.ts";
import { footprintGrid } from "../../../shared/layout/footprint-plan.ts";
import { roomPieces } from "../../../shared/layout/footprint-floor.ts";
import type { RoomPiece } from "../../../shared/layout/footprint-floor.ts";
import { toPlan } from "../../../shared/layout/place-frame.ts";
import type { PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { homeTypology, typologyOf } from "./city-map-homes.ts";
import { cityById } from "./city-registry.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { mapBuildingId, mapVisits } from "./city-map-visit.ts";
import type { StreetBuilding } from "./street-scene.ts";

const map = cityMap("amsterdam"), visits = mapVisits(map, new Set()), amsterdam = cityById("amsterdam");
type Home = StreetBuilding & { frame: PlaceFrame };
const open = (b: MapBuilding): Home => visits.open(mapBuildingId(b.index))!.building as Home;
const grid = (b: MapBuilding) => footprintGrid({ rings: b.rings, door: b.rings[0]![0]!, base: .34, eave: b.top, kind: "house", scale: RESIDENT_SCALE });
// A fixed spread of the map's homes of one kind, as they open (by the text a visit shows).
const WHAT: Readonly<Record<string, string>> = { canal: "A canal house", portiek: "Portiek flats", "amsterdam-school": "Amsterdam School flats" };
const YEARS: Readonly<Record<string, [number, number]>> = { canal: [1200, 1860], portiek: [1860, 1915], "amsterdam-school": [1915, 1940] };
function homes(type: string, count: number): Home[] {
  const [from, to] = YEARS[type]!, all = map.buildings.filter((b) => b.use === "house" && !b.outline && b.partOf === undefined
    && b.rings[0]!.length >= 3 && b.year >= from && b.year < to);
  const found: Home[] = [];
  for (let i = 0; i < 4 * count && found.length < count; i++) {
    const home = open(all[Math.floor(i * all.length / (4 * count))]!);
    if (home.visit?.startsWith(WHAT[type]!)) found.push(home);
  }
  return found;
}
const pieces = (home: Home, floor: number): RoomPiece[] => roomPieces(home.frame, home.plan.floors[floor] ?? []);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

test("a canal house has its hall along a party wall with the stairs at its end, a WC off it and front and back rooms en suite", () => {
  const canals = homes("canal", 24);
  assert.ok(canals.length >= 20, canals.length + " canal houses");
  let suites = 0;
  let along = 0;
  for (const home of canals) {
    const { layout } = home.frame, rooms = home.plan.floors.flat();
    const zs = home.frame.rings[0]!.map((p) => p[1]), what = "canal house " + home.id;
    // One row of rooms beside a hall on one long side: the hall nearer that wall than the middle of the house.
    const lo = Math.min(...zs), hi = Math.max(...zs), hall = (layout.hall[0] + layout.hall[1]) / 2;
    if (layout.rows === 2 || Math.abs(hall - (lo + hi) / 2) > (hi - lo) * .2) along++;
    assert.ok(layout.stairX > layout.hallRun[0] && layout.stairX < layout.hallRun[1], what + ": the stairs stand in the hall");
    const bel = home.plan.floors.findIndex((floor) => floor.some((room) => room.name === "Front room"));
    assert.ok(bel >= 0 && bel <= 1, what + ": a front room on the bel-etage");
    const cut = pieces(home, bel), front = cut.find((p) => p.room.name === "Front room")!, back = cut.find((p) => p.room.suite)!;
    const wc = cut.find((p) => p.room.type === "wc");
    assert.ok(wc?.room.closet, what + ": a WC of its own");
    // The WC is a closet off the hall: small, with its door on the hall line.
    assert.ok((wc.strip[1] - wc.strip[0]) * (wc.strip[3] - wc.strip[2]) < 2.2 * layout.scale ** 2, what + ": the WC is a closet");
    assert.ok(near(wc.doorZ, layout.hall[0]) || near(wc.doorZ, layout.hall[1]), what + ": the WC opens on the hall");
    assert.ok(back && (back.room.type === "kitchen" || back.room.type === "living"), what + ": a back room en suite");
    if (near(front.strip[1], back.strip[0]) && front.door === back.door) suites++;
    assert.ok(rooms.some((room) => room.type === "bath" && room.closet), what + ": a shower room upstairs");
    if (home.plan.floors.length >= 3) assert.ok(home.plan.floors.at(-1)!.every((room) => room.type === "attic"), what + ": the attic on top");
  }
  assert.ok(along >= canals.length * .8, along + " of " + canals.length + " have their hall along a party wall");
  assert.ok(suites >= canals.length * .8, suites + " of " + canals.length + " open front room and back room into each other");
});

test("a portiek or Amsterdam School flat has one flat a floor on its corridor: front room, WC, bedroom and kitchen", () => {
  for (const type of ["portiek", "amsterdam-school"]) {
    const flats = homes(type, 12);
    assert.ok(flats.length >= 8, flats.length + " " + type);
    for (const home of flats) {
      const what = type + " " + home.id;
      home.plan.floors.forEach((floor, index) => {
        const types = floor.map((room) => room.type);
        assert.ok(["living", "wc", "kitchen"].every((t) => types.includes(t)), what + " floor " + index + ": " + types.join());
        // Every room opens on the one corridor (the hall), none behind another.
        for (const piece of pieces(home, index)) assert.equal(piece.tier, 0, what + " " + piece.room.name + " opens on the corridor");
      });
      if (type === "amsterdam-school" && home.plan.floors[0]!.some((room) => room.type === "bedroom"))
        assert.ok(home.plan.floors[0]!.some((room) => room.type === "bath"), what + " has a shower room");
    }
  }
});

test("variants come from the building, never from chance", () => {
  const canals = homes("canal", 60), sets = new Set<string>();
  for (const home of canals) {
    const b = map.buildings[Number(home.id.slice(4))]!, first = home.plan.floors, again = open(b).plan.floors;
    assert.deepEqual(again.map((floor) => floor.map((room) => room.name + room.set)), first.map((floor) => floor.map((room) => room.name + room.set)));
    for (const room of first.flat()) if (room.set) sets.add(room.set);
    assert.equal(homeTypology(amsterdam, b, grid(b))?.id, homeTypology(amsterdam, b, grid(b))?.id);
  }
  for (const set of ["front", "front-piano", "diner", "dining", "souterrain", "attic", "attic-studio"]) assert.ok(sets.has(set), "some canal house has " + set);
});

test("Amsterdam's households keep their bedrooms and stand where they can walk out", () => {
  const project = amsterdamSociety(), scene = cityMapScene(project, true, true);
  let typed = 0;
  for (const building of scene.buildings.values()) {
    if (building.kind !== "house" || !building.frame) continue;
    const frame = building.frame, floors = building.plan.floors;
    typed += building.finish ? 1 : 0;
    const sleepers = floors.flat().filter((room) => room.type === "bedroom").flatMap((room) => room.people.map((p) => p.id));
    assert.deepEqual(new Set(sleepers), new Set(building.members.map((p) => p.id)), building.id + " sleeps everyone");
    floors.forEach((_, index) => {
      const cut = roomPieces(frame, floors[index]!);
      for (const seat of floorInWorld(building, index).seats) {
        const [x, , z] = toPlan(frame, seat.at), local: [number, number] = [x - frame.x, z - frame.z];
        const room = cut.find((piece) => piece.room.people.some((p) => p.id === seat.p.id));
        assert.ok(room, building.id + " " + seat.p.id + " has a room");
        const [l, r, n, f] = room.rect, slack = .35 * frame.layout.scale;
        assert.ok(local[0] > l - slack && local[0] < r + slack && local[1] > Math.min(n, room.doorZ) - slack && local[1] < Math.max(f, room.doorZ) + slack,
          building.id + " " + seat.p.id + " stands in " + room.room.name);
      }
    });
  }
  assert.ok(typed >= 10, typed + " households live in a canal house or a flat of their time");
});

test("Florence classifies homes deterministically across palazzo, casa-torre, casa-a-schiera and palazzina", () => {
  const flCity = cityById("florence"), flMap = cityMap("florence");
  const counts = new Map<string, number>();
  for (const b of flMap.buildings) {
    if (b.use !== "house" || b.outline || b.hidden) continue;
    const t = typologyOf(flCity, b);
    if (t) counts.set(t.id, (counts.get(t.id) ?? 0) + 1);
  }
  for (const id of ["palazzo", "casa-torre", "casa-a-schiera", "palazzina"]) {
    assert.ok((counts.get(id) ?? 0) >= 50, id + " count " + (counts.get(id) ?? 0));
  }
});
