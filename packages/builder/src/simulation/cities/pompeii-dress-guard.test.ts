// Guard (runs on the base too): every figure in Pompeii, named or anonymous, wears the dress of the period and never modern
// clothes. It reads only what the base already has (the skin entry, the dressing schema and societyOutfits), so on the
// base it fails because the unnamed crowd has no outfit and no one wears the period sets, not because a module is missing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { characterDressingSchema, skinEntrySchema, societyOutfits, validateSociety } from "@noopolis/model";
import { pompeiiSociety } from "./pompeii-society.ts";

// The spec: the garment sets of AD 79 (reconstructed; see roman-period-outfits.ts) and the older Roman ids.
const ROMAN: readonly string[] = [
  "tunica-poor", "tunica-citizen", "tunica-puer", "tunica-servus", "tunica-opifex", "tunica-femina", "sacerdos-linen", "miles-sagum",
  "histrio", "gladiator-thraex", "gladiator-retiarius", "tunic", "toga", "toga-praetexta", "magistrate-toga", "stola-palla", "worker-cloak", "vigiles-kit",
];
const entry = (slug: string) => skinEntrySchema.parse(JSON.parse(readFileSync(new URL(`../../../../registry/skins/${slug}/entry.json`, import.meta.url), "utf8")));
const society = validateSociety(pompeiiSociety());
const outfits = societyOutfits(society, characterDressingSchema.parse(entry("pompeii").characters));

test("every named person of Pompeii wears a garment set of the period", () => {
  assert.ok(society.people.length > 90);
  for (const person of society.people) {
    const outfit = outfits.get(person.id);
    assert.ok(outfit && ROMAN.includes(outfit), person.id + " wears " + outfit);
  }
});

test("every anonymous walker wears one too, and the crowd shows the range of the period", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 4000; i++) {
    const outfit = outfits.get("walker." + i + ".pompeii");
    assert.ok(outfit && ROMAN.includes(outfit), "walker " + i + " wears " + outfit);
    seen.add(outfit);
  }
  assert.ok(seen.size >= 6, "the crowd wears " + [...seen].join(", "));
});

test("the named people show the roles: matron in stola, slave, worker in an apron, decurion in the toga, gladiator, priest, soldier", () => {
  const worn = new Set(society.people.map((p) => outfits.get(p.id)));
  for (const id of ["stola-palla", "tunica-servus", "tunica-opifex", "toga", "gladiator-thraex", "sacerdos-linen", "miles-sagum"])
    assert.ok(worn.has(id), id + " is worn by someone named; they wear " + [...worn].join(", "));
});

test("control: Rome, Athens and Amsterdam do not dress by period", () => {
  for (const slug of ["rome", "athens", "amsterdam"]) {
    const characters = entry(slug).characters;
    assert.ok(characters, slug);
    assert.equal(societyOutfits(society, characterDressingSchema.parse(characters)).get("walker.1.pompeii"), undefined, slug);
  }
});
