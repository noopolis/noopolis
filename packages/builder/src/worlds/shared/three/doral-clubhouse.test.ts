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

it("closes both portico returns, the high hall and the link to the west gallery", () => {
  const house = clubhouseShell();
  for (const [x, z, dir, reach] of [[-45, 54, -1, 2], [-101, 54, 1, 2], [-85, -3, 1, 3], [-85, 6, 1, 4]] as const) {
    for (const h of [1.4, 4.9, 7.1]) {
      const ray = new Raycaster(new Vector3(x, h, z), new Vector3(dir, 0, 0), 0, reach);
      expect(ray.intersectObject(house).length).toBeGreaterThan(0);
    }
  }
  const high = new Raycaster(new Vector3(-85, 6, 0), new Vector3(1, 0, 0), 0, 10);
  expect(high.intersectObject(house).length).toBeGreaterThan(0);
  house.geometry.dispose();
  house.material.dispose();
});
