import { expect, test } from "vitest";
import { inFootprint } from "../../../shared/layout/index.ts";
import type { LightMap } from "../../../shared/three/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { ancientNight, drawAncientLamps } from "./ancient-night.ts";
import { classicalStreetProp } from "./ancient-props.ts";
import { bakeLight } from "./city-backdrop-light.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { cityPalette } from "./city-palettes.ts";

const finish = <T>(steps: Generator<void, T>): T => { for (;;) { const step = steps.next(); if (step.done) return step.value; } };
const texel = ({ frame: [l, n, w, d], width, height }: Pick<LightMap, "frame" | "width" | "height">, x: number, z: number): number =>
  (Math.floor((z - n) / d * height) * width + Math.floor((x - l) / w * width)) * 4;

for (const city of ["rome", "pompeii"] as const) test(`the lamps of ${city} hang before walls, apart, and shine from the height of their street`, () => {
  const map = cityMap(city), { lamps, shops } = ancientNight(map);
  expect(lamps.length).toBeGreaterThan(city === "rome" ? 1500 : 150);
  expect(shops.length).toBeGreaterThan(lamps.length);
  const inside = lamps.filter(({ at }) => map.buildingsNear(...at).some((b) => !b.hidden && !b.outline && inFootprint(at, b.rings)));
  expect(inside.filter(({ kind }) => kind !== "fire-basket")).toEqual([]);
  const sorted = [...lamps].sort((a, b) => a.at[0] - b.at[0]);
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j]!.at[0] - sorted[i]!.at[0] < 5; j++)
    if (sorted[i]!.kind !== "fire-basket" || sorted[j]!.kind !== "fire-basket") expect(Math.abs(sorted[j]!.at[1] - sorted[i]!.at[1]) + sorted[j]!.at[0] - sorted[i]!.at[0]).toBeGreaterThan(5);

  // The light fades with the height over the ground. On a hill, measured from the lowest street, nothing is left of it.
  const light = bakeLight(map, new Map()), own = finish(light.lamps!.light!()), field = finish(light.lamps!.all());
  expect(own.rise).toBeCloseTo(map.maxGroundOffset);
  for (const { at } of lamps) {
    const spot = texel(own, ...at), ground = map.groundOffset(...at);
    expect(own.data[spot]).toBeGreaterThan(90);
    expect(Math.abs(own.data[spot + 3]! / 255 * own.rise! - ground)).toBeLessThan(0.7);
    expect(Math.abs(field.data[texel(field, ...at) + 3]! / 255 * field.rise! - ground)).toBeLessThan(1);
  }
  for (const { at } of shops.slice(0, 500)) expect(own.data[texel(own, ...at) + 1]).toBeGreaterThan(40);
}, 60_000);

test("the lamp posts of Rome and Pompeii stand in every look but the Detailed one, those of Athens in all", () => {
  for (const [city, look] of [["rome", "plain"], ["pompeii", "plain"], ["athens", undefined]] as const) {
    const sink = new BackdropSink(256, city);
    classicalStreetProp(sink, "lamp", 0, 0, 0, 0, city, cityPalette(city).detail);
    expect(sink.props.map((prop) => prop.look)).toEqual([look]);
  }
  const map = cityMap("rome"), sink = new BackdropSink(256, "rome");
  drawAncientLamps(sink, map, [-60, 60, -80, 80]);
  expect(sink.props.length).toBeGreaterThan(10);
  expect(new Set(sink.props.map((prop) => prop.look))).toEqual(new Set(["detailed"]));
  expect(new Set(sink.props.map((prop) => prop.near)).size).toBeLessThan(4);
}, 60_000);
