import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import {
  act, fixturesInUse, floorInWorld, homeActivity, restSkeleton, streetLocator, streetNavigation,
} from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "./street-paths-context.ts";

test("Mara, Julian and Alma perform purposeful basin chores with running water instead of standing idle", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const locate = streetLocator(city, project, streetNavigation(city, project).resolve);

  for (const [placeId, personId, minute] of [
    ["home-mara-julian", "mara", 7 * 60 + 18],
    ["home-mara-julian", "julian", 7 * 60 + 32],
    ["home-vega", "alma", 7 * 60 + 22],
  ] as const) {
    const home = city.places.get(placeId)!;
    const floor = floorInWorld(home.building, home.floor);
    const spot = locate.houseSpot(placeId, personId, minute)!;
    assert.equal(spot.room, "bath", `${personId} is in bath`);
    assert.equal(spot.rest?.act, "freshen", `${personId} has purposeful freshen chore at basin`);
    const used = [...fixturesInUse(floor.fixtures ?? [], [{ at: spot.at, walking: false }])];
    assert.ok(used.some((id) => id.includes("kit/basin")), `${personId} reaches basin (${used.join(", ")})`);
  }

  // Verify freshen produces distinct purposeful motion over time (wash hands vs brush teeth).
  const measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 };
  const rest = restSkeleton("standing", measures);
  const place = { kind: "stand" as const, act: "freshen" as const, top: .6, front: .22 };
  const ys = [0, 3, 6, 9, 12, 15, 18].map((t) => act({ id: "mara", t, rest, measures, place }).pose.hands[1].at[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) > .12, `freshen should alternate hand height (wash vs brush): ${ys.map((y) => y.toFixed(2)).join(", ")}`);
});

test("overlapping bathroom schedules divert the second member to a useful alternate task", () => {
  const laptop = [{ id: "l", kind: "tool" as const, label: "laptop", count: 1 }];
  const base = { role: "Adult", story: "", goal: "", instructions: "", teamIds: ["home"], tools: [], traits: [], householdRole: "adult" as const, trips: [], items: laptop };
  const members = [
    { ...base, id: "a", name: "A" },
    { ...base, id: "b", name: "B" },
  ];
  const site = { kind: "house" as const, members };
  const meals = { breakfast: { kind: "breakfast" as const, start: 8 * 60, end: 8 * 60 + 30 }, dinner: { kind: "dinner" as const, start: 20 * 60, end: 20 * 60 + 45 } };
  // At 08:30 (breakfast end) both workers schedule bath; the second must divert to a useful alternate task.
  assert.equal(homeActivity(site, "a", 8 * 60 + 30, meals), "bath");
  assert.notEqual(homeActivity(site, "b", 8 * 60 + 30, meals), "bath");
  for (let m = 0; m < 1440; m++) {
    const inBath = members.filter((p) => homeActivity(site, p.id, m, meals) === "bath");
    assert.ok(inBath.length <= 1, `minute ${m}: ${inBath.length} members in bath simultaneously`);
  }
});
