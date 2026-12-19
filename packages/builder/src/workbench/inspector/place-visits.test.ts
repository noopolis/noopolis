import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { emptySociety, type Society } from "@noopolis/model";
import type { ScannedTick } from "../../simulation/live/index.ts";
import { addVisits, emptyVisits } from "./place-visits.ts";

const team = (id: string, groupType: string): Society["teams"][number] =>
  ({ id, name: id, groupType, parentId: "root", color: "blue", description: "", mode: "flat", dynamics: "" });
const person = (id: string, teamIds: string[]): Society["people"][number] =>
  ({ id, name: id, role: "", teamIds, story: "", goal: "", instructions: "", tools: [] });
const society: Society = {
  ...emptySociety("demo", "Demo"), rootGroupId: "root",
  teams: [{ ...team("root", "Society"), parentId: null }, team("shop", "Organization"), team("home", "Household")],
  people: [person("gerrit", ["home", "shop"]), person("anneke", ["home"])],
};
const shop = society.teams[1]!;
const tick = (at: number, events: unknown[]): ScannedTick => ({ tick: at, simTime: at * 15, localMinute: 540 + at / 4, events, messages: [], actResults: [] });
const arrived = (actor: string, target: string, at?: number) => ({ kind: "presence.arrived", actor, target, payload: { tick: at } });

describe("a place's visitor history", () => {
  test("counts only recorded arrivals at the place or its rooms, and tells staff from visitors", () => {
    const visits = addVisits(society, shop, emptyVisits(), [
      tick(0, [arrived("gerrit", "shop", 0)]),
      tick(1, [arrived("gerrit", "shop"), { kind: "presence.left", actor: "anneke", target: "home" }]),
      tick(2, [arrived("anneke", "shop/counter"), arrived("anneke", "shopfront"), arrived("anneke", "home")]),
    ]);
    assert.deepEqual(visits.visits.map((v) => [v.person, v.tick, v.staff]), [["gerrit", 1, true], ["anneke", 2, false]]);
    assert.deepEqual([visits.first, visits.last, visits.gaps], [0, 2, []]);
  });

  test("an empty stretch has no entries, and ticks the recording dropped are named as gaps", () => {
    const first = addVisits(society, shop, emptyVisits(), [tick(4, []), tick(6, [])]);
    const next = addVisits(society, shop, first, [tick(7, []), tick(20, [arrived("anneke", "shop")])]);
    assert.equal(first.visits.length, 0);
    assert.deepEqual(next.gaps.map((g) => [g.from, g.to]), [[4, 6], [7, 20]]);
    assert.deepEqual(next.visits.map((v) => v.person), ["anneke"]);
  });
});
