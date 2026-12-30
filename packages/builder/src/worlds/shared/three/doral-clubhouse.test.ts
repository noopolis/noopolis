import { Raycaster, Vector3 } from "three";
import { expect, it } from "vitest";
import { clubhouseShell } from "./doral-clubhouse.ts";

it("supports the round roof with continuous walls from twelve bearings at all three storeys", () => {
  const house = clubhouseShell();
  for (const h of [1.5, 5.3, 10.1]) for (let i = 0; i < 12; i++) {
    const dir = new Vector3(Math.cos(i * Math.PI / 6), 0, Math.sin(i * Math.PI / 6));
    const hits = new Raycaster(new Vector3(-73.2, h, 45.418), dir, 0, 14.8).intersectObject(house);
    expect(hits.length).toBeGreaterThan(0);
  }
  expect(house.geometry.getAttribute("position").count).toBeLessThan(60000);
  house.geometry.dispose();
  house.material.dispose();
});
