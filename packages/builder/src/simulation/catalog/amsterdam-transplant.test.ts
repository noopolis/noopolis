// A society is portable: the Amsterdam society laid onto another area of the city's map (the Jordaan, or a drawn
// polygon) binds every place to a real building or open space inside that area, by kind and size, the same way every
// time, and still compiles a playable world under the 1 MB cap. No code knows which city or area it is.
import { test } from "vitest";
import assert from "node:assert/strict";
import {
  MAX_WORLD_UTF8_BYTES, cityProjection, compileProject, insideRing, parseCityAreas, parseCityDefinition, projectAreas, utf8ByteLength,
  validateSociety, type MapArea, type Society,
} from "@noopolis/model";
import amsterdamCity from "@noopolis/registry/cities/amsterdam/city.json" with { type: "json" };
import amsterdamAreas from "@noopolis/registry/cities/amsterdam/areas.geo.json" with { type: "json" };
import { streetContext } from "../../worlds/contract/index.ts";
import { liveSessionFiles } from "../live/index.ts";
import { amsterdamSociety } from "./amsterdam-society.ts";

const city = parseCityDefinition(amsterdamCity, "amsterdam"), projection = cityProjection(city.map.origin);
const areas = projectAreas(parseCityAreas(amsterdamAreas), projection);
const ringOf = (id: string): [number, number][] => areas.find((area) => area.id === id)!.ring;

const laidOnto = (mapArea: MapArea): Society => validateSociety({ ...amsterdamSociety(), mapArea });
// Where each place stands, by id.
function placesOf(project: Society): Map<string, { x: number; z: number; use: string }> {
  const scene = streetContext(project)()?.city;
  assert.ok(scene?.mapSkip, "laid out on the real map");
  return new Map([...scene.buildings.values()].map((b) => [b.id, { x: b.x, z: b.z, use: b.use }]));
}

test("the Amsterdam society laid onto the Jordaan takes buildings and open spaces inside the Jordaan only", { timeout: 120000 }, () => {
  const project = laidOnto({ area: "jordaan" }), jordaan = ringOf("jordaan"), places = placesOf(project);
  assert.ok(places.size >= 40, places.size + " places");
  for (const [id, { x, z }] of places) assert.ok(insideRing([x, z], jordaan), id + " stands inside the Jordaan");
  // The centre's own layout puts most of them elsewhere.
  const centre = placesOf(validateSociety(amsterdamSociety()));
  const moved = [...centre].filter(([id, at]) => places.get(id)?.x !== at.x || places.get(id)?.z !== at.z);
  assert.ok(moved.length > 30, moved.length + " places moved");
});

test("a transplant is deterministic and compiles under the 1 MB cap with no warnings", { timeout: 120000 }, () => {
  const once = [...placesOf(laidOnto({ area: "jordaan" }))], again = [...placesOf(laidOnto({ area: "jordaan" }))];
  assert.deepEqual(again, once);
  const files = compileProject(laidOnto({ area: "jordaan" }), liveSessionFiles);
  const session = Object.entries(files).find(([name]) => name.endsWith("live-session.json"))?.[1];
  const { world, warnings } = JSON.parse(String(session)) as { world: string; warnings: string[] };
  const simfile = String(files[world.startsWith("preview/") ? world : "preview/" + world] ?? files[world]);
  assert.deepEqual(warnings, []);
  assert.ok(utf8ByteLength(simfile) <= MAX_WORLD_UTF8_BYTES, utf8ByteLength(simfile) + " bytes");
});

test("a drawn polygon works as an area does: De Wallen drawn by hand holds every place", { timeout: 120000 }, () => {
  const wallen = ringOf("de-wallen");
  const polygon = wallen.map(([x, z]) => projection.unproject(x, z));
  const places = placesOf(laidOnto({ polygon }));
  for (const [id, { x, z }] of places) assert.ok(insideRing([x, z], wallen), id + " stands inside the drawn area");
});
