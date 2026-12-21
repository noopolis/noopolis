// A known canal house keeps its real roof: Het Huis met den Hoofden (Keizersgracht 123). Its 3D BAG model has a
// saddle roof over the back wing, ridge about 19.2 m above the ground, running away from the canal (east south east),
// with both slopes falling about 4 m within 2.5 m of the ridge. The points below are on that ridge, in the Dutch
// national grid (RD New), as the 3D BAG gives them.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cityProjection } from "@noopolis/model";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { roofHeight } from "../src/worlds/engines/street/layout/city-map-roof-model.ts";
import { rdToWgs84 } from "./city-roofs-bag.ts";

const city = JSON.parse(readFileSync(new URL("../../registry/cities/amsterdam/city.json", import.meta.url), "utf8")) as
  { map: { origin: [number, number] } };
const { project } = cityProjection(city.map.origin);
const at = (x: number, y: number): [number, number] => { const [lat, lon] = rdToWgs84(x, y); return project(lat, lon); };

// The ridge's middle and its direction in the grid (east, north).
const RIDGE: [number, number] = [120971.75, 487726.5];
const ALONG: [number, number] = [0.874, -0.486];
const ACROSS: [number, number] = [0.486, 0.874];

describe("Het Huis met den Hoofden", () => {
  const map = cityMap("amsterdam");
  const house = map.buildings.find((b) => b.name === "Het Huis met den Hoofden" && !b.hidden);
  const metres = (along: number, across: number): number => {
    const [x, z] = at(RIDGE[0] + ALONG[0] * along + ACROSS[0] * across, RIDGE[1] + ALONG[1] * along + ACROSS[1] * across);
    return roofHeight(house!.roofModel!, x, z) * CITY_UNIT;
  };

  it("has the 3D BAG roof", () => {
    expect(house?.roofModel).toBeDefined();
  });

  it("puts the ridge at its real height and keeps it level along its real direction", () => {
    expect(metres(0, 0)).toBeGreaterThan(18.4);
    expect(metres(0, 0)).toBeLessThan(20);
    expect(Math.abs(metres(-3, 0) - metres(3, 0))).toBeLessThan(0.5);
  });

  it("falls away on both sides of the ridge", () => {
    expect(metres(0, 0) - metres(0, -2.5)).toBeGreaterThan(2.5);
    expect(metres(0, 0) - metres(0, 2.5)).toBeGreaterThan(2.5);
  });
}, 600_000);
