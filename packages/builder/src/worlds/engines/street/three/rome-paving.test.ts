import { expect, test } from "vitest";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { colosseumSite } from "../layout/colosseum-plan.ts";
import { PAVING } from "../layout/colosseum-outside.ts";
import { COLOSSEUM_AXIS, COLOSSEUM_ROUND, FORA, TRAJAN_SQUARE } from "../../../shared/three/index.ts";

const map = cityMap("rome"), square = (name: string) => map.cover.find((c) => c.name === name)!;

test("the basalt street begins where the travertine round the Colosseum ends", () => {
  const b = map.buildings.find((o) => o.name === "Amphitheatrum Flavium")!, site = colosseumSite(map, b), [cx, cz, a, c] = COLOSSEUM_ROUND, [ax, az] = COLOSSEUM_AXIS;
  for (let bay = 0; bay < 80; bay += 5) {
    const [x, , z] = site.at(bay, -PAVING, 0), edge = Math.hypot(((x - cx) * ax + (z - cz) * az) / a, ((z - cz) * ax - (x - cx) * az) / c);
    expect(Math.abs(edge - 1) * 43 * CITY_UNIT, `bay ${bay}`).toBeLessThan(.3);
  }
});

test("marble lies on the square of Trajan alone, and the other squares of the fora lie inside the paved ground", () => {
  const [l, r, n, f] = TRAJAN_SQUARE, within = ([x, z]: readonly number[]): boolean => x! >= l && x! <= r && z! >= n && z! <= f;
  expect(square("Forum of Trajan").rings[0]!.every(within)).toBe(true);
  for (const name of ["Forum of Trajan", "Forum of Augustus", "Forum of Caesar", "Forum Romanum"]) for (const [x, z] of square(name).rings[0]!) {
    const inside = Math.min(...FORA.map(([ax, az], i) => { const [bx, bz] = FORA[(i + 1) % FORA.length]!; return ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az); }));
    expect(inside, `${name} ${x},${z}`).toBeGreaterThan(-2);
  }
});
