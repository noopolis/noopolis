// Cars drive straight on, so nothing may stand in the lanes that a city's own session drives.
import { afterAll, beforeAll, expect, test } from "vitest";
import { renderLook, setRenderLook } from "../src/worlds/core/index.ts";
import { useMeasuredDoral } from "../src/worlds/engines/street/layout/doral-venue-test-support.ts";
import { laneStreets } from "./city-map-bake-lane-posts.ts";

// The app draws these signals on the kerb of their junction, which reaches into a turning lane: the map cannot move them.
const KNOWN: Readonly<Record<string, readonly string[]>> = {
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

test("the lanes of Doral are free on the plain map and on the measured one", async () => {
  setRenderLook("current");
  const plain = await standing("doral");
  setRenderLook("detailed");
  useMeasuredDoral();
  expect([plain, await standing("doral")]).toEqual([[], []]);
}, 60_000);
