import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseProjectWorld, projectPopulation, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "./amsterdam-society.ts";
import { populations } from "../../worlds/contract/index.ts";
import { resolveCityTransit } from "../../worlds/engines/street/layout/city-transit-hubs.ts";
import { liveSessionFiles } from "../live/index.ts";
import { railBoardPlaces } from "../live/rail-board-places.ts";

test("Amsterdam compiles NS corridor train services and rail-origin routes", () => {
  const society = validateSociety(amsterdamSociety());
  const settings = projectPopulation(society, populations.preset);
  const network = resolveCityTransit(society);
  assert.ok(railBoardPlaces(society.population, settings, network).length >= 1, "rail board stops resolve from NS lines");
  const files = compileProject(society, liveSessionFiles);
  const session = JSON.parse(String(files["live-session.json"])) as {
    transitLines?: Record<string, { mode: string; underground?: boolean }>;
  };
  const world = parseProjectWorld(files, "preview/Simfile").world;
  const trains = Object.keys(session.transitLines ?? {}).filter((id) => {
    const meta = session.transitLines![id]!;
    return meta.mode === "train" && !meta.underground;
  });
  assert.ok(trains.length >= 3, `expected NS train services (saw ${trains.join(", ")})`);
  assert.ok(world.services?.["line-ic-direct"], "ic-direct lowered");
  const railIn = Object.keys(world.routes ?? {}).filter((id) => id.startsWith("rail-in-west-rail"));
  assert.ok(railIn.length >= 1, `rail-origin routes: ${railIn.join(", ")}`);
  assert.ok(
    JSON.stringify(world.cohorts ?? {}).includes("map-portal-west-rail"),
    "commuter cohorts should anchor home at the west rail portal",
  );
});