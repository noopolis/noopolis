import { expect, test } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import { trafficInstances } from "../../../shared/three/index.ts";
import { romeSociety } from "../../../../simulation/cities/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { nearestOnRing, pointInRing } from "../layout/city-map-plane.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { squareLife, squareOccupants, type SquarePose } from "../layout/street-square-life.ts";
import { outdoorAreas, parkDog, withoutShowSeats } from "./park-activity.ts";

test("the two bench users stay seated, a dog stays by one and the crowd count stays fixed", () => {
  const benches = [-1, 1].map(side => ({ x: side * 2, y: .34, z: -1, heading: Math.PI / 2 }));
  const park = { id: "park", x: 0, z: 0, y: .34, halfW: 5, halfD: 4, benches };
  const ids = Array.from({ length: 10 }, (_, i) => "crowd-at.park." + i);
  for (const tick of [0, 20, 200]) {
    const people = squareLife(park, ids, "park", tick, 1);
    expect(people.map(p => p.id)).toEqual(ids);
    expect(people.filter(p => p.activity === "sitting")).toHaveLength(2);
    expect(people[0]).toMatchObject({ ...benches[0], moving: false, dog: true });
    const owner = people[0]!;
    const dog = parkDog(owner.id, [owner.x, owner.y, owner.z, owner.heading], 1, 1);
    expect(dog.at![0]).toBeCloseTo(owner.x + .85);
    expect(trafficInstances([dog])[0]?.body?.look?.look).toBe("dog");
  }
  expect(squareLife(park, [], "park", 5, 1)).toEqual([]);
});

test("the many visitors of a square in Rome stand all over it, on its slope, and never in one heap", () => {
  const city = cityMapScene(romeSociety(), false, false, undefined, false), map = cityMap("rome"), areas = withoutShowSeats(outdoorAreas(city));
  for (const name of ["forum-trajan", "subura-lacus", "eq-forum-esquilinum", "colosseum-plaza"]) {
    const area = areas.find(({ id }) => id === name)!, people: SquarePose[] = [], squares = new Map<string, number>();
    squareOccupants([area], [], { [name]: 15_000 }, "rome", 100, .7, [-1e4, 1e4, -1e4, 1e4], (pose) => { people.push(pose); });
    expect(people.length).toBeGreaterThan(50);
    for (const { x, z } of people) {
      const square = [x, z].map((v) => Math.floor(v * 2.4 / 10)).join(); // Ten metres wide.
      squares.set(square, (squares.get(square) ?? 0) + 1);
    }
    expect(Math.max(...squares.values()), name).toBeLessThanOrEqual(14);
    expect(people.filter(({ x, z }) => pointInRing([x, z], area.ring!)).length / people.length, name).toBeGreaterThan(.8); // Some of a group at the edge stand a step beside it.
    expect(Math.max(...people.map(({ x, y, z }) => Math.abs(y - WALK_Y - map.groundOffset(x, z)))), name).toBeLessThan(.1);
    // Nobody stands in a house, nor on the steps round the foot of the Colosseum, three units wide.
    expect(people.filter(({ x, z, moving }) => !moving && map.buildingsNear(x, z, 3).some((b) => !b.outline && !b.hidden && !!b.rings[0]
      && (inFootprint([x, z], b.rings) || b.name === "Amphitheatrum Flavium" && nearestOnRing([x, z], b.rings[0]).distance < 3))), name).toHaveLength(0);
  }
});
