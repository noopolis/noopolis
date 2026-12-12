import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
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
  // Behind each one at an open window (but on a landmark's balconies, before its own glass), a lit room the facade opens
  // its window onto, on the same building, and the window's two leaves; nobody's window stands open before they come to it.
  const poses = applause.poses(...run(21 * 60 + 1.6)), of = (kind: string, list = applause.props) => list.filter((p) => String(p.vehicleModel).startsWith(kind));
  const rooms = of("window-room"), landmark = poses.filter((p) => p.mode === "walk" && p.id.includes(".lm.")).length;
  assert.ok(landmark > 0 && rooms.length <= peak - landmark && rooms.length > (peak - landmark) * .9 && rooms.every((room) => room.standsOn !== undefined));
  assert.equal(of("window-leaf").length, 2 * rooms.length);
  // Mara and Julián live in Palacio Raggio: the view cuts it open at their floor, so its balconies stand empty from there up.
  const home = city.places.get("home-mara-julian")!, floorY = home.building.frame!.levels[home.floor]!;
  assert.ok(poses.filter((p) => p.mode === "walk" && p.id.includes(".lm.")).every((p) => (p.at?.[1] ?? 0) < floorY), "nobody over the cut");
  // Seen from afar, only the rooms draw; framed close, a window's leaves draw too.
  const leaf = of("window-leaf")[0]!, [x = 0, , z = 0] = leaf.at!, built: string[] = [];
  const view = (zoom: number) => sceneCamera([x - 50, x + 50, z - 50, z + 50], 10, { yaw: .3, tilt: .3, zoom, orbitPan: { x: 0, y: 0 } }, 1280, 800, false, leaf.at);
  const drawn = (zoom: number): string[] => {
    built.length = 0;
    applause.poses(...run(21 * 60 + 1.6));
    applause.instances((props) => { built.push(...props.map((p) => String(p.vehicleModel))); return []; }, undefined, view(zoom));
    return built.filter((model) => model.startsWith("window-leaf"));
  };
  assert.equal(drawn(1).length, 0, "no leaves on far windows");
  assert.ok(built.some((model) => model.startsWith("window-room")), "the rooms in view draw");
  // Looking away from the block, none of it draws.
  const away = streetApplause(city, project, 1);
  built.length = 0;
  away.poses(...run(21 * 60 + 1.6));
  away.instances((props) => { built.push(...props.map((p) => String(p.vehicleModel))); return []; }, undefined,
    sceneCamera([x + 400, x + 500, z + 400, z + 500], 10, { yaw: .3, tilt: .3, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800));
  assert.equal(built.length, 0, "nothing drawn off the canvas");
  assert.ok(drawn(4).length > 0, "leaves on a window framed close");
  applause.poses(...run(20 * 60 + 59.95));
  assert.equal(of("window-room").length, starting);
  assert.ok(poses.every((p) => p.mode === "walk"), "only the neighbours walk with the street's people; their windows are props");
  const open = applause.now?.open;
  assert.ok(open && open.bits.some((b) => b > 0) && applause.now?.custom === "ar-aplauso-21");
  // A day the custom did not hold, and a scene with no date: nobody comes out.
  const dated = (date?: string): Society => ({ ...project, liveSession: { ...project.liveSession, ...(date ? { date } : { date: undefined }) } });
  assert.equal(streetApplause(city, dated("2020-06-10"), 1).poses(...run(21 * 60 + 1)).length, 0);
  assert.equal(streetApplause(city, dated(), 1).poses(...run(21 * 60 + 1)).length, 0);
}, 120_000);
