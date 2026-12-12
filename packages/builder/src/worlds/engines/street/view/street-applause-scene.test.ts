import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";
import { streetApplause } from "./street-applause.ts";

// Minutes of the run's first day (it starts at 07:00), as the view hands them: the local minute and the minutes run.
const run = (time: number): [number, number] => [time, time - 420];

test("Almagro's block claps at 21:00 on 25 March 2020 from opened windows and balconies, and only on a date the custom held", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city;
  const applause = streetApplause(city, project, 1);
  const people = (time: number): number => applause.poses(...run(time)).filter((p) => p.mode === "walk").length;
  assert.equal(people(20 * 60 + 58), 0);
  const starting = people(20 * 60 + 59.95), joining = people(21 * 60 + .2), peak = people(21 * 60 + 1.6), fading = people(21 * 60 + 2.9);
  assert.ok(starting >= 1 && starting <= 3, `${starting} start it`);
  assert.ok(joining > starting && joining < peak / 3, `${joining} join in the first seconds`);
  assert.ok(peak >= 150, `${peak} neighbours at the peak`);
  assert.ok(fading > 0 && fading < peak * .7, `${fading} still out as it fades`);
  assert.equal(people(21 * 60 + 6), 0);
  // Behind each one out (but on a landmark's balconies, before its own glass), a lit room the facade opens its window onto,
  // on the same building; nobody's window stands open before they come to it.
  const poses = applause.poses(...run(21 * 60 + 1.6)), rooms = poses.filter((p) => String(p.vehicleModel).startsWith("window-room"));
  const landmark = poses.filter((p) => p.mode === "walk" && p.id.includes(".lm.")).length;
  assert.ok(landmark > 0 && rooms.length === peak - landmark && rooms.every((room) => room.standsOn !== undefined));
  // Mara and Julián live in Palacio Raggio: the view cuts it open at their floor, so its balconies stand empty from there up.
  const home = city.places.get("home-mara-julian")!, floorY = home.building.frame!.levels[home.floor]!;
  assert.ok(poses.filter((p) => p.mode === "walk" && p.id.includes(".lm.")).every((p) => (p.at?.[1] ?? 0) < floorY), "nobody over the cut");
  assert.equal(applause.poses(...run(20 * 60 + 59.95)).filter((p) => String(p.vehicleModel).startsWith("window-room")).length, starting);
  const open = applause.now?.open;
  assert.ok(open && open.bits.some((b) => b > 0) && applause.now?.custom === "ar-aplauso-21");
  // A day the custom did not hold, and a scene with no date: nobody comes out.
  const dated = (date?: string): Society => ({ ...project, liveSession: { ...project.liveSession, ...(date ? { date } : { date: undefined }) } });
  assert.equal(streetApplause(city, dated("2020-06-10"), 1).poses(...run(21 * 60 + 1)).length, 0);
  assert.equal(streetApplause(city, dated(), 1).poses(...run(21 * 60 + 1)).length, 0);
}, 120_000);
