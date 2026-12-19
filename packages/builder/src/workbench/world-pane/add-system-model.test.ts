import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { installBanking, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { addSystemRows } from "./add-system-model.ts";
import { weatherSummary } from "./systems-panel-model.ts";

describe("Add a system", () => {
  const amsterdam = validateSociety(registryDocument("society/amsterdam"));

  test("lists the board's systems with this project's state, and the ones with no model as unavailable", () => {
    const { cards, packages } = addSystemRows(amsterdam, true);
    assert.deepEqual(cards.map((c) => [c.kind, c.name]), [["Services", "Weather service"], ["Broadcasts", "TV bulletin"], ["Measure", "Visit counter"],
      ["Linked worlds", "Shared weather"], ["Transit", "Public transport"]]);
    assert.equal(cards[0]?.detail, "Amsterdam climate · " + weatherSummary(amsterdam));
    assert.deepEqual(cards.filter((c) => c.unavailable).map((c) => c.id), ["bulletin", "linked"]);
    assert.ok(cards.filter((c) => !c.unavailable).every((c) => c.action), "every available card opens something");
    assert.match(cards[4]?.detail ?? "", /^\d+ lines · Stops and timetables$/);
    assert.equal(packages[1]?.detail, amsterdam.people.length + " residents · Set the mix");
  });

  test("banking reads as installed only once the package is in, and transit only where the world runs it", () => {
    const plain = structuredClone(amsterdam);
    delete plain.liveSession?.banking;
    assert.equal(addSystemRows(plain, false).packages[0]?.detail, "Cards, cash machines & pay · Install");
    assert.equal(addSystemRows(plain, false).cards.some((c) => c.id === "transit"), false);
    installBanking(plain);
    assert.equal(addSystemRows(plain, false).packages[0]?.detail, "Cards, cash machines & pay · Active");
  });
});
