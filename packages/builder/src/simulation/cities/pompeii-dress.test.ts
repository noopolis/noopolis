// Guard: every figure in Pompeii, named or anonymous, wears the dress of the period and never modern clothes. Fails on
// the base, where the Pompeii skin dressed civilians in "tunic" only by variety and left the unnamed crowd bare.
// Control: the other cities' skins do not dress by period, so their figures keep their own outfits.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import {
  characterDressingSchema, modernDressIds, periodCrowdShares, periodOutfit, romanDressIds, romanPeriodOutfits, skinEntrySchema,
  societyOutfits, validateSociety,
} from "@noopolis/model";
import { pompeiiSociety } from "./pompeii-society.ts";

const skin = (slug: string) => skinEntrySchema.parse(JSON.parse(
  readFileSync(new URL(`../../../../registry/skins/${slug}/entry.json`, import.meta.url), "utf8")));
const dressing = characterDressingSchema.parse(skin("pompeii").characters);
const society = validateSociety(pompeiiSociety());
const outfits = societyOutfits(society, dressing);

test("every named person of Pompeii has a period garment set and none is modern", () => {
  assert.ok(society.people.length > 90);
  for (const person of society.people) {
    const outfit = outfits.get(person.id);
    assert.ok(outfit && romanDressIds.includes(outfit), person.id + " wears " + outfit);
    assert.ok(!modernDressIds.includes(outfit), person.id + " wears modern dress");
  }
});

test("every anonymous walker has a period garment set too, and the crowd shares add up to the whole", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 4000; i++) {
    const outfit = outfits.get("walker." + i + ".pompeii");
    assert.ok(outfit && romanDressIds.includes(outfit), "walker " + i + " wears " + outfit);
    seen.add(outfit);
  }
  assert.equal(periodCrowdShares.reduce((sum, [, share]) => sum + share, 0), 100);
  for (const [id] of periodCrowdShares) assert.ok(seen.has(id), id + " appears in the crowd");
});

test("the named people show the range: matron in stola, slaves in undyed tunics, a worker in an apron, a decurion in the toga, a gladiator", () => {
  const worn = new Set(society.people.map((p) => outfits.get(p.id)));
  for (const id of ["stola-palla", "tunica-servus", "tunica-opifex", "toga", "gladiator-thraex"])
    assert.ok(worn.has(id as never), id + " is worn by someone named");
  assert.equal(periodOutfit({ role: "Gladiator of the Julian troupe", woman: false, child: false, wealthy: false }), "gladiator-thraex");
  assert.equal(periodOutfit({ role: "Priest of Isis", woman: false, child: false, wealthy: false }), "sacerdos-linen");
  assert.equal(periodOutfit({ role: "Baker", woman: false, child: true, wealthy: true }), "tunica-puer");
  for (const id of romanPeriodOutfits) assert.ok(romanDressIds.includes(id));
});

test("control: Rome, Athens and Amsterdam do not dress by period, so their figures keep their own outfits", () => {
  for (const slug of ["rome", "athens", "amsterdam"]) {
    const characters = skin(slug).characters;
    assert.equal(characters && characterDressingSchema.parse(characters).period, undefined, slug + " has no period dressing");
  }
  const rome = characterDressingSchema.parse(skin("rome").characters);
  assert.equal(societyOutfits(society, rome).get("walker.1.pompeii"), undefined, "an unnamed id stays bare under a skin that is not period");
});
