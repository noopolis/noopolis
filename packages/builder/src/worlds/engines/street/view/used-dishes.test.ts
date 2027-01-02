import { expect, it } from "vitest";
import { ageGroup, bodyScaleOf, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { clearMindDishes, dishesAt, dishSpots, floorInWorld, noteDishLeft, noteDishesCleared, robotSeatHeight, streetLocator, streetNavigation, thingSpots } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";

it("sets the plate of a meal on the top of the table that is drawn", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  let seats = 0;
  for (const home of city.places.values()) for (const member of home.kind === "house" ? home.members : []) {
    const seat = schedule.seatIn(home.id, member.id, "kitchen"), inside = seat?.inside && city.places.get(seat.inside.id);
    if (!seat || seat.rest?.kind !== "table" || !inside) continue;
    const table = floorInWorld(inside.building, seat.inside!.floor).fixtures?.find((f) => f.name === "dining-table" && Math.hypot(f.at[0]! - seat.at[0]!, f.at[2]! - seat.at[2]!) < .6);
    if (!table) continue;
    seats++;
    expect(seat.at[1]! + robotSeatHeight * seat.scale * (ageGroup(member) === "teen" ? 1 : bodyScaleOf(member)) + seat.rest.top!, home.id).toBeCloseTo(table.at[1]! + .76 * table.scale[1]!, 1.7);
  }
  expect(seats).toBeGreaterThan(4);
});

it("stands used dishes on the furniture of a real home", async ({ onTestFinished }) => {
  onTestFinished(() => clearMindDishes());
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-mara-julian")!;
  const schedule = streetLocator(city, project, streetNavigation(city, project).resolve), fixtures = floorInWorld(home.building, home.floor!).fixtures!;
  const spots = (laid = false) => dishSpots(dishesAt(home.id), (id, room) => schedule.seatIn(home.id, id, room), fixtures, laid);
  const near = (at: readonly number[], name: string) => Math.min(...fixtures.filter((f) => f.name === name).map((f) => Math.hypot(f.at[0]! - at[0]!, f.at[2]! - at[2]!) / f.scale[0]!));
  for (const who of ["mara", "julian"]) for (const what of ["plate", "cup"] as const) noteDishLeft(home.id, "kitchen", who, what);
  const table = spots();
  expect(table).toHaveLength(4);
  expect(spots(true), "the finished table of the flat already has a plate and a cup at each place").toEqual([]);
  noteDishLeft(home.id, "living room", "mara", "cup");
  expect(spots()).toHaveLength(5);
  const floor = fixtures[0]!.at[1]!;
  for (const spot of spots()) expect(spot.at[1]! - floor).toBeGreaterThan(.1);
  expect(new Set(spots().map((s) => s.at.map((v) => v.toFixed(3)).join())).size).toBe(5);
  noteDishesCleared(home.id, "kitchen", ["mara", "mara", "julian", "julian"], false);
  for (const spot of spots().filter((_, i) => i > 0)) expect(near(spot.at, "sink-60")).toBeLessThan(1);
  const plates = (laid: boolean) => spots(laid).filter((s) => s.what === "plate").map((s) => s.scale);
  expect(plates(true)).toEqual(plates(false).map((scale) => scale * .63));
});

it("lays loose things on the furniture of a real home and by its door", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  let homes = 0;
  for (const home of city.places.values()) {
    if (home.kind !== "house" || !schedule.seatIn(home.id, "", "kitchen")) continue;
    homes++;
    const fixtures = floorInWorld(home.building, home.floor!).fixtures!, floor = schedule.seatIn(home.id, "", "kitchen")!.ground;
    const at = (spot?: string, count = 1) => thingSpots(Array.from({ length: count }, () => ({ item: "book", ...(spot && { spot }) })), (room) => schedule.seatIn(home.id, "", room), fixtures);
    // The furniture of the flat stands on the same floor, so nothing sinks into it.
    expect(fixtures.find((f) => f.name === "fridge")!.at[1]!).toBeCloseTo(floor, 5);
    const metre = schedule.seatIn(home.id, "", "kitchen")!.scale;
    for (const [spot, low, high] of [["table", .6, .9], ["sofa", .3, .7], ["bed", 0, .01], ["desk", 0, .95], ["doorway", 0, .01], ["living room", 0, .01]] as const) {
      const [thing] = at(spot), room = schedule.seatIn(home.id, "", spot === "table" ? "kitchen" : spot === "bed" ? "bedroom" : "living room")!;
      expect(thing, home.id + " " + spot).toBeDefined();
      expect(room.holds(thing!.at), home.id + " " + spot).toBe(true);
      expect((thing!.at[1]! - floor) / metre, home.id + " " + spot).toBeGreaterThanOrEqual(low - .01);
      expect((thing!.at[1]! - floor) / metre, home.id + " " + spot).toBeLessThanOrEqual(high);
    }
    const row = at("table", 3);
    for (const [i, one] of row.entries()) for (const other of row.slice(i + 1)) expect(Math.hypot(one.at[0]! - other.at[0]!, one.at[2]! - other.at[2]!) / metre, home.id).toBeGreaterThan(.2);
  }
  expect(homes).toBeGreaterThan(5);
});
