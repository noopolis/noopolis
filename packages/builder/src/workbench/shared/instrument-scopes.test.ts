import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { PlaceReadingStore } from "./instrument-readings.ts";
import { CITY_SCOPE, resolveScopes, scopeReadings, scopesOf } from "./instrument-scopes.ts";

describe("instrument scopes", () => {
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));

  test("offers the whole city, districts with several places, then each place", () => {
    const scopes = scopesOf(amsterdam);
    assert.equal(scopes[0]?.value, CITY_SCOPE);
    assert.ok(scopes.filter((s) => s.kind === "place").length > 5);
    assert.deepEqual(resolveScopes(amsterdam, ["nope", CITY_SCOPE]).map((s) => s.value), [CITY_SCOPE]);
    for (const district of scopes.filter((s) => s.kind === "district")) assert.ok(district.ids.length > 1);
  });

  test("a district or city total is the sum of its places, never invented", () => {
    const store = new PlaceReadingStore();
    store.watch(["a", "b"]);
    const frame = (tick: number, agents: { id: string; place?: string; to?: string; moving: boolean; waiting?: boolean }[]) => ({ tick, time: "10:00", agents });
    store.ingest(frame(0, [{ id: "x", to: "a", moving: true, waiting: true }, { id: "y", to: "b", moving: true, waiting: true }]));
    store.ingest(frame(1, [{ id: "x", place: "a", moving: false }, { id: "y", place: "b", moving: false }]));
    const total = scopeReadings(store, { value: "s", label: "s", ids: ["a", "b"], kind: "district" });
    assert.equal(total?.visits, 2);
    assert.equal(total?.people.size, 2);
    assert.equal(total?.queue[0]?.value, 2);
    assert.equal(scopeReadings(store, { value: "s", label: "s", ids: ["zzz"], kind: "place" }), undefined);
  });
});
