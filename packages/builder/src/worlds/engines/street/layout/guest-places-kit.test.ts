import assert from "node:assert/strict";
import { test } from "vitest";
import type { Society } from "@noopolis/model";
import { gridSociety } from "../../../../simulation/cities/index.ts";
import { streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import { preloadInteriorKit } from "../../../shared/three/index.ts";
import { metropolisScene } from "./street-models.ts";

// Where each person stands at each place and the walk there, keyed by place and person.
function guestPlaces(project: Society): Map<string, string> {
  const city = metropolisScene(project), locate = streetLocator(city, project, streetNavigation(city, project).resolve);
  const places = [...project.teams.map((team) => team.id), ...(project.outdoorPlaces ?? []).map((place) => place.id)];
  return new Map(places.flatMap((place) => project.people.map((person): [string, string] =>
    [place + "/" + person.id, JSON.stringify(locate(place, person.id))])));
}

// The session compiles guest walks from the floor's solids. A page that has drawn a cutaway holds the kit's models,
// so the solids must not depend on them, or the same design compiles to another navigation after drawing.
test("guest places and the walks to them stay the same once a view loads the interior kit", async () => {
  const project = gridSociety(12, { layout: "metropolis" });
  const before = guestPlaces(project);
  await preloadInteriorKit();
  const after = guestPlaces(project), changed = [...before].filter(([key, spot]) => after.get(key) !== spot).map(([key]) => key);
  assert.equal(after.size, before.size);
  assert.deepEqual(changed, []);
});
