import { expect, test } from "vitest";
import { trafficInstances } from "../../../shared/three/index.ts";
import { squareLife } from "../layout/street-square-life.ts";
import { parkDog } from "./park-activity.ts";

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
