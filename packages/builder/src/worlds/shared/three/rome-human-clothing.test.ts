// Guard: everybody in Rome of AD 320, named or anonymous, is a person in Roman dress, never a robot and never in modern
// clothes. It asks the same two places the street asks: the skin's outfits and the live body looks of the preset.
import assert from "node:assert/strict";
import { test } from "vitest";
import { modernDressIds, romanDressIds, societyOutfits, validateSociety } from "@noopolis/model";
import { liveBodyLooks, skins } from "../../core/index.ts";
import { projectFromTemplate, registryTemplate } from "../../../simulation/catalog/index.ts";

const society = validateSociety(projectFromTemplate(registryTemplate("society/rome")));
const dressing = skins.get(society.sceneRenderer ?? "")?.characters;
assert.ok(dressing, "the preset of Rome opens with a skin that dresses its people");
const outfits = societyOutfits(society, dressing), looks = liveBodyLooks(society);
const crowd = Array.from({ length: 4000 }, (_, i) => `walker.${i}.rome`);

test("everybody in Rome wears Roman dress, in the skin's outfits and in the live looks", () => {
  assert.ok(society.people.length > 90);
  for (const id of [...society.people.map((person) => person.id), ...crowd]) for (const worn of [outfits.get(id), looks.periodOutfit?.(id)])
    assert.ok(worn && romanDressIds.includes(worn) && !modernDressIds.includes(worn), `${id} wears ${worn}`);
});

test("nobody in Rome is a robot, also in a saved society that still asks for robots", () => {
  const saved = liveBodyLooks({ ...society, bodyLooks: { mix: [{ look: "robot", share: 1 }] } });
  for (const id of [...society.people.map((person) => person.id), ...crowd]) for (const look of [looks(id), saved(id)])
    assert.notEqual(look, "robot", id);
});

test("the women of Rome wear a woman's dress and the men a man's", () => {
  const worn = (name: string) => outfits.get(society.people.find((person) => person.name === name)?.id ?? "nobody");
  for (const name of ["Valeria Severina", "Aurelia Flavia", "Pompeia Livia"]) assert.equal(worn(name), "stola-palla", name);
  for (const name of ["Caecilia Faustina", "Daphne Hortulana", "Phyllis Rosaria"]) assert.equal(worn(name), "tunica-femina", name);
  for (const name of ["Dama (Household Slave)", "Geta (Esquiline Carter)", "Vitalis Frondator"])
    assert.ok(!["stola-palla", "tunica-femina"].includes(worn(name) ?? ""), `${name} wears ${worn(name)}`);
});
