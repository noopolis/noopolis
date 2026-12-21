import assert from "node:assert/strict";
import { test } from "vitest";
import { teamFields } from "./model.ts";
import { clockTime } from "../civics/civics-effects.ts";
import { nextOpening, openAt, placeWindows } from "./opening-hours.ts";
import type { Person, Society, Team } from "./schema.ts";
import { dailyPlan } from "./whereabouts.ts";

const place = (id: string, name: string, extra: Partial<Team> = {}): Team => ({ ...teamFields(id, name, "jordaan", "gold"), ...extra });
const town = (): Society => ({
  id: "town", name: "Town", description: "", relations: [], people: [],
  teams: [
    { ...teamFields("jordaan", "Jordaan"), mapSymbol: "district" },
    place("smit", "Smit family", { groupType: "Household", mapSymbol: "house" }),
    place("office", "Canal Office", { groupType: "Organization" }),
    // Added by name only, its kind never picked.
    place("bakery", "Jordaan Bakery", { groupType: "Organization" }),
  ],
});
const adult = (id: string): Person =>
  ({ id, name: id, role: "", story: "", goal: "", instructions: "", tools: [], teamIds: ["smit", "office"] });
const minute = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

test("a place named as a kind keeps that kind's hours: a bakery closes in the evening", () => {
  const windows = placeWindows(town(), "bakery");
  assert.ok(openAt(windows, minute("12:15")), "open at lunch");
  assert.ok(!openAt(windows, minute("19:15")), "closed in the evening");
  assert.equal(clockTime(nextOpening(windows, minute("19:15")) ?? -1), "06:30");
  assert.deepEqual(placeWindows(town(), "smit"), [], "a home keeps no hours");
});

test("nobody goes out to a place that is closed when they would be there", () => {
  const s = town();
  let lunches = 0;
  for (let i = 0; i < 60; i++) {
    for (const leg of dailyPlan(s, adult("gijs-" + i))) {
      if (leg.to !== "bakery") continue;
      const windows = placeWindows(s, "bakery"), at = minute(leg.departure) + leg.minutes;
      assert.ok(openAt(windows, at), leg.id + " at " + leg.departure + " finds the bakery open");
      lunches += Number(leg.id === "lunch");
    }
  }
  assert.ok(lunches > 0, "people still lunch at the bakery while it is open");
});
