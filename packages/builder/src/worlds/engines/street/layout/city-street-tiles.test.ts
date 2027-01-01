// A street whose own things cannot come is built without them: the offline file has no server to ask.
import assert from "node:assert/strict";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { loadStreetIndex, requestStreetTile, resetStreetTiles } from "./city-street-tiles.ts";

beforeEach(() => pinLook("detailed"));
afterEach(() => { pinLook(null); vi.unstubAllGlobals(); resetStreetTiles(); });

it.each([
  ["cannot be asked for", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["is not there", () => Promise.resolve(new Response("", { status: 404 }))],
])("waits for the list of a street's things only while it is on its way: it %s", async (_case, answer) => {
  const fetch = vi.fn(answer);
  vi.stubGlobal("fetch", fetch);
  assert.ok(requestStreetTile("amsterdam", 0, 0), "the list is on its way");
  await loadStreetIndex("amsterdam");
  await vi.waitFor(() => assert.equal(requestStreetTile("amsterdam", 0, 0), false));
  for (let frame = 0; frame < 5; frame++) requestStreetTile("amsterdam", 0, 0);
  expect(fetch).toHaveBeenCalledTimes(1);
});
