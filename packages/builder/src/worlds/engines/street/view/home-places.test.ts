import { expect, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { loadStreetData, streetContext } from "../layout/street-paths-context.ts";

// Two bodies drawn on one chair stand less than a hand apart; a place beside it is over half a metre off in its own home.
it.each(["scene-covid-couple", "berlin", "amsterdam"])("gives every resident of %s an own place in the kitchen and the living room", async (id) => {
  const project = validateSociety(registryDocument("society/" + id));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  const shared: string[] = [];
  let families = 0;
  for (const home of city.places.values()) {
    if (home.kind !== "house" || home.members.length < 3) continue;
    families++;
    for (const room of ["kitchen", "living room"]) {
      const seats = home.members.map((member) => schedule.seatIn(home.id, member.id, room));
      seats.forEach((a, i) => seats.slice(i + 1).forEach((b) => {
        if (a && b && Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) < .25 * a.scale) shared.push(home.id + " " + room);
      }));
    }
  }
  expect(families).toBeGreaterThan(1);
  expect(shared).toEqual([]);
}, 60_000);

it("seats all three of the Sosa family at their table", async () => {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  await loadStreetData(project);
  const city = streetContext(project)()!.city, home = city.places.get("home-sosa")!;
  const schedule = streetLocator(city, project, streetNavigation(city, project).resolve);
  expect(home.members.map((member) => schedule.seatIn(home.id, member.id, "kitchen")?.rest?.kind)).toEqual(["table", "table", "table"]);
});
