import { describe, expect, it } from "vitest";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { SHOP_AWNING, shopCode } from "../../../shared/layout/index.ts";
import { guessedFronts, knownFronts, litByLamps } from "./city-shop-light.ts";

const building = (index: number, use: string, x: number): MapBuilding => ({
  index, rings: [[[x, 0], [x + 4, 0], [x + 4, 4], [x, 4]]], use, roof: "flat", top: 4, base: 0, year: 1900, centre: [x + 2, 2], box: [x, x + 4, 0, 4],
} as MapBuilding);

describe("the light of the shops on the pavement", () => {
  it("comes from the free walls of shops, not from houses or shared walls", () => {
    const buildings = [building(0, "house", 0), building(1, "shop", 4), building(2, "house", 8)];
    const map: CityMap = Object.assign(Object.create(cityMap("amsterdam")), { buildings, buildingsNear: () => buildings });
    const steps = guessedFronts(map);
    let step = steps.next();
    while (!step.done) step = steps.next();
    expect(step.value.map(([a, b]) => [a, b])).toEqual([[[8, 0], [4, 0]], [[4, 4], [8, 4]]]);
  });

  it("leaves a vacant shop of the file dark, whatever hangs over it", () => {
    const front = (code: number): number[] => [code, 0, 0, 30, 0];
    expect(knownFronts(front(shopCode("vacant", 3) + SHOP_AWNING))).toEqual([]);
    const cafes = Array.from({ length: 16 }, (_, i) => front(shopCode("cafe", i))).flat();
    expect(knownFronts(cafes)).toHaveLength(16);
    expect(knownFronts(cafes)[0]!.slice(0, 2)).toEqual([[0, 0], [3, 0]]);
  });

  it("goes with the street lamps: every city of today, none of the old ones", () => {
    for (const city of ["berlin", "amsterdam", "paris", "new-york", "tokyo", "florence"]) expect(litByLamps(city)).toBe(true);
    for (const city of ["rome", "pompeii", "athens"]) expect(litByLamps(city)).toBe(false);
  });
});
