// A page keeps the layout its worker works out: the parts it posts, cloned as a message would be, must give the page
// the very layout, floors and session that laying the world out in place gives.
import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { adoptMapLayoutPart, amsterdamMapLaidOut, amsterdamMapLayout, amsterdamMapLayoutParts } from "./amsterdam-map-layout.ts";

const floorsOf = (project: ReturnType<typeof validateSociety>) => amsterdamMapLayout(project).placed.map(({ site, footprint }) =>
  [site.place.id, footprint?.frame.layout, footprint?.frame.levels, footprint?.floors().map((rooms) => rooms.map((room) => room.name))]);

test("a layout adopted from a worker's parts is the one laid out in place, floors and session alike", { timeout: 60000 }, () => {
  const project = validateSociety(amsterdamSociety()), other = { ...project, name: project.name + " elsewhere" };
  const inPlace = prepareSession(project), floors = floorsOf(project);
  const parts = structuredClone([...amsterdamMapLayoutParts(project)]);
  assert.deepEqual(parts.map((part) => Object.keys(part)), [["layout"], ["floors"]]);
  amsterdamMapLayout(other);
  assert.equal(amsterdamMapLaidOut(project), false);
  for (const part of parts) adoptMapLayoutPart(project, part);
  assert.equal(amsterdamMapLaidOut(project), true);
  assert.deepEqual(floorsOf(project), floors);
  const adopted = prepareSession(project);
  assert.equal(adopted.error, undefined);
  assert.equal(adopted.key, inPlace.key);

  // The page takes the worker's floors instead of planning them again.
  const [layout, planned] = structuredClone(parts);
  assert.ok(layout && planned && "floors" in planned);
  const [id, plan] = Object.entries(planned.floors)[0]!;
  plan.levels = plan.levels.map((level) => level + 1);
  amsterdamMapLayout(other);
  adoptMapLayoutPart(project, layout);
  adoptMapLayoutPart(project, planned);
  const footprint = amsterdamMapLayout(project).placed.find(({ site }) => site.place.id === id)?.footprint;
  assert.deepEqual(footprint?.frame.levels, plan.levels);
});
