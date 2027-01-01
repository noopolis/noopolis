// Cars drive straight on, so nothing may stand in the lanes that a city's own session drives.
import { afterAll, beforeAll, expect, test } from "vitest";
import { renderLook, setRenderLook } from "../src/worlds/core/index.ts";
import { cityMap, loadCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { furnitureLook } from "../src/worlds/engines/street/three/city-detail-furniture.ts";
import { useMeasuredDoral } from "../src/worlds/engines/street/layout/doral-venue-test-support.ts";
import { laneStreets } from "./city-map-bake-lane-posts.ts";

// The app draws these signals on the kerb of their junction, which reaches into a turning lane: the map cannot move them.
const KNOWN: Readonly<Record<string, readonly string[]>> = {
  berlin: ["signals -168,-19"],
  paris: ["signals -1151,-220", "signals -229,119", "signals 167,184"],
};
const standing = async (id: string): Promise<string[]> =>
  [...new Set((await laneStreets(id)).posts().map(({ kind, at }) => `${kind} ${at.map(Math.round).join()}`))].sort();

const look = renderLook();
beforeAll(() => setRenderLook("detailed"));
afterAll(() => setRenderLook(look));

test.each(["amsterdam", "amsterdam-ndsm", "berlin-zehlendorf", "buenos-aires-almagro", "evian", "florence", "new-york", "paris", "tokyo"])(
  "no lamp, post, rack or light of %s stands in a lane that its cars drive", async (id) => {
    expect(await standing(id)).toEqual(KNOWN[id] ?? []);
  }, 60_000);

test("a rack that was moved keeps its hoops and bicycles", async () => {
  await loadCityMap("paris");
  const moved = cityMap("paris").furniture.filter((item) => item.from);
  expect(moved).toHaveLength(30);
  for (const { kind, at, from } of moved) expect([kind, furnitureLook({ kind, at, from: from! })]).toEqual(["bike-rack", furnitureLook({ kind, at: from! })]);
  // Without it, the new place would pick other bicycles.
  expect(moved.some((item) => furnitureLook({ kind: item.kind, at: item.at }) !== furnitureLook(item))).toBe(true);
});

test("the lanes of Berlin are free in the plain look, which draws the posts of its map", async () => {
  setRenderLook("current");
  const left = await standing("berlin");
  setRenderLook("detailed");
  expect(left).toEqual(KNOWN["berlin"]);
}, 60_000);

test("the lanes of Doral are free on the plain map and on the measured one", async () => {
  setRenderLook("current");
  const plain = await standing("doral");
  setRenderLook("detailed");
  useMeasuredDoral();
  expect([plain, await standing("doral")]).toEqual([[], []]);
}, 60_000);
