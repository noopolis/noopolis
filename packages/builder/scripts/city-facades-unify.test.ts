import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { dressedShells } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { collectUnifiedFronts } from "./city-facades-unify.ts";

describe("city-facades-unify", () => {
  it("unifies split stepped bay-window segments on Prinsengracht/Herengracht houses so narrow edges never drop as black slabs", () => {
    const map = cityMap("amsterdam");
    // b=10177 (Prinsengracht bay-window house next to red shutters) & b=8436 (Herengracht Times Hotel)
    const targets = [map.buildings[10177]!, map.buildings[8436]!];
    const around = new Set(targets);
    for (const b of targets) {
      for (const nb of map.buildingsNear(b.centre[0], b.centre[1], 14)) around.add(nb);
    }
    const outlineOf = (part: typeof targets[number]) =>
      part.partOf === undefined ? undefined : map.buildings[part.partOf];
    const { drawn, party } = dressedShells(targets, [...around], outlineOf, map, false);

    // Place synthetic canal panoramas straight in front of both houses (east of Prinsengracht, west of Herengracht)
    const panos = [
      { cx: map.buildings[10177]!.centre[0] + 10, cz: map.buildings[10177]!.centre[1], surface: "W" as const },
      { cx: map.buildings[8436]!.centre[0] - 10, cz: map.buildings[8436]!.centre[1] - 4, surface: "W" as const },
    ];
    const unified = collectUnifiedFronts(drawn, party, panos, () => true);

    const b10177 = unified.find((u) => u.buildingIndex === 10177);
    const b8436 = unified.find((u) => u.buildingIndex === 8436);
    assert.ok(b10177, "expected unified front for Prinsengracht b=10177");
    assert.ok(b8436, "expected unified front for Herengracht b=8436");
    // Both stepped facades have multiple narrow front/jog segments (< 2.6 m) that must be captured in members!
    assert.ok(b10177.members.length >= 3, `expected >= 3 unified member edges on b=10177, got ${b10177.members.length}`);
    assert.ok(b8436.members.length >= 3, `expected >= 3 unified member edges on b=8436, got ${b8436.members.length}`);
  });
});
