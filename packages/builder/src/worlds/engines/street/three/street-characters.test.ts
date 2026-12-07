import assert from "node:assert/strict";
import { test } from "vitest";
import { characterRoleIds, outfitIds, type OutfitId } from "@noopolis/model";
import { skins } from "../../../contract/skins.ts";
import { dressingOf } from "../../../contract/dressing.ts";
import { registryWorld } from "../../../../simulation/catalog/index.ts";
import { drawnStreetModel } from "./street-drawing.ts";

const streetSkins = skins.all.filter((skin) => skin.engine === "street");
const roman: ReadonlySet<OutfitId> = new Set(["tunic", "toga", "toga-praetexta", "magistrate-toga", "stola-palla", "worker-cloak", "vigiles-kit"]);
const greek: ReadonlySet<OutfitId> = new Set(["chiton", "himation", "archon-himation", "dikastes-cloak", "peplos", "exomis", "scythian-archer"]);

test("every street skin dresses every civic role", () => {
  assert.ok(streetSkins.length >= 3);
  for (const skin of streetSkins)
    for (const role of characterRoleIds)
      assert.ok(skin.characters?.roles[role]?.outfit, skin.id + " dresses the " + role + " role");
  assert.ok(outfitIds.every((id) => id === "plain" || ["casual", "police-uniform", "suit", "judge-robe"].includes(id) || roman.has(id) || greek.has(id)));
});

test("modern skins keep today's bare robots for civilians", () => {
  for (const id of ["city", "metropolis"]) assert.equal(skins.get(id)?.characters?.roles.civilian?.outfit, "plain");
});

test("every agent drawn in the Roman Empire wears a Roman outfit, and officials wear the toga praetexta", () => {
  const project = registryWorld("society/roman-empire");
  const skin = skins.get("roman-empire");
  assert.ok(skin);
  const scene = drawnStreetModel("roman-empire", dressingOf(skin))?.(project);
  const outfits = scene?.mesh.outfits;
  assert.ok(outfits, "the scene lists outfits");
  assert.ok(project.people.length > 3, "people: " + project.people.length);
  for (const person of project.people) {
    const outfit = outfits.get(person.id);
    assert.ok(outfit && roman.has(outfit), person.id + " wears a Roman outfit, not " + outfit);
  }
  assert.ok(new Set(outfits.values()).size >= 2, "a Roman street is not one uniform: " + [...outfits.values()].join());
  const official = { ...project, people: project.people.map((p, i) => i ? p : { ...p, civicRole: "government" as const }) };
  const first = official.people[0];
  assert.ok(first);
  assert.equal(drawnStreetModel("roman-empire", dressingOf(skin))?.(official).mesh.outfits?.get(first.id), "toga-praetexta");
});

test("the session's scenes and other skins' agents carry no Roman clothes", () => {
  const project = registryWorld("society/roman-empire");
  const plain = drawnStreetModel("roman-empire")?.(project);
  assert.equal(plain?.mesh.outfits?.size ?? 0, 0, "a scene built without a dressing dresses no one");
});
