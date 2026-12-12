import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { streetApplause } from "./street-applause.ts";

// Minutes of the run's first day (it starts at 07:00), as the view hands them: the local minute and the minutes run.
const run = (time: number): [number, number] => [time, time - 420];

test("Almagro's neighbours clap at 21:00 on 25 March 2020, and only on a date the custom held", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const applause = streetApplause(city, project, 1);
  const count = (time: number): number => applause.poses(...run(time)).length;
  assert.equal(count(20 * 60 + 50), 0);
  const early = count(21 * 60 + .2), full = count(21 * 60 + 1), late = count(21 * 60 + 3.5);
  assert.ok(full >= 40, `${full} neighbours at 21:01`);
  assert.ok(early > 0 && early < full, "the first are out as the hour strikes, the rest still coming");
  assert.ok(late > 0 && late < full, "they go back in by turns");
  assert.equal(count(21 * 60 + 10), 0);
  assert.equal(applause.poses(...run(21 * 60 + 1)).length, full);
  assert.ok(applause.now && applause.now.clapping > 0 && applause.now.custom === "ar-aplauso-21");
  // A day the custom did not hold, and a scene with no date: nobody comes out.
  const dated = (date?: string): Society => ({ ...project, liveSession: { ...project.liveSession, ...(date ? { date } : { date: undefined }) } });
  assert.equal(streetApplause(city, dated("2020-06-10"), 1).poses(...run(21 * 60 + 1)).length, 0);
  assert.equal(streetApplause(city, dated(), 1).poses(...run(21 * 60 + 1)).length, 0);
}, 120_000);
