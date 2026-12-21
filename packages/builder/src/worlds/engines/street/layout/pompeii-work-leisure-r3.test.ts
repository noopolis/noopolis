// Round 3 guard: the food lane owns every parcel the repo's food data lists. The work and leisure lane must not
// furnish any of them as a workshop, even when its trade table (r9-i1-p3, r6-i13-p6) or generic rule would match.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { pompeiiWorkLabels } from "./pompeii-work-house-fittings.ts";
import { POMPEII_FOOD_TRADE_PIDS } from "./pompeii-food-trade-ids.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";
import { pompeiiWorkSpec, pompeiiWorkSpecById } from "./pompeii-work-registry.ts";

const ROMAN: Readonly<Record<string, number>> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9 };
const source = (file: string): unknown => JSON.parse(readFileSync(new URL(`../../../../../scripts/pompeii-sources/${file}`, import.meta.url), "utf8"));

/** P-LOD ids of a food data file: the plod_id, or the id the address spells (VII.2.20 is r7-i2-p20). */
function foodIds(file: string, key: string): string[] {
  const rows = (source(file) as Record<string, readonly { plod_id?: string; address?: string }[]>)[key]!;
  return rows.flatMap((r) => {
    if (r.plod_id) return [r.plod_id.replace("urn:p-lod:id:", "")];
    const m = /^([IVX]+)\.(\d+)\.(\d+)$/.exec(r.address ?? "");
    return m ? [`r${ROMAN[m[1]!]}-i${m[2]}-p${m[3]}`] : [];
  });
}

const room = { id: "a", use: "taberna", ring: [[0, 0], [4, 0], [4, 4], [0, 4]] };
const plan = (id: string): PompeiiHouse => ({ id, rooms: [room], domus: false }) as unknown as PompeiiHouse;
const works = { use: "works", name: "" } as never;

test("no parcel in the food data files gets a work-leisure workshop", () => {
  const ids = [...foodIds("shops-bakeries.json", "bakeries"), ...foodIds("shops-thermopolia.json", "thermopolia")];
  assert.ok(ids.length > 100, `read ${ids.length} food parcels`);
  for (const id of ids) {
    assert.ok(POMPEII_FOOD_TRADE_PIDS.has(id), `${id} is in the food id list`);
    assert.equal(pompeiiWorkSpecById(id), undefined, `${id} has no trade spec`);
    assert.equal(pompeiiWorkSpec(plan(id), works), undefined, `${id} gets no generic workshop`);
    assert.equal(pompeiiWorkLabels(plan(id), works), undefined, `${id} gets no workshop label`);
  }
});

test("the nine generic-workshop mistakes and the two trade-table mistakes go to the food lane", () => {
  for (const id of ["r1-i12-p5", "r7-i3-p9", "r6-i13-p17", "r1-i3-p27", "r5-i3-p8", "r6-i5-p15", "r7-i2-p20", "r7-i4-p29", "r9-i1-p3", "r6-i13-p6"]) {
    assert.equal(pompeiiWorkSpec(plan(id), works), undefined, id);
  }
  assert.ok(pompeiiWorkSpec(plan("r7-i7-p30"), works), "r7-i7-p30 stays a workshop until the food lane rebinds the Mensa to p31");
});

test("the two stationers and painters labels say Reconstructed", () => {
  for (const id of ["r1-i2-p24", "r1-i7-p16"]) {
    const label = pompeiiWorkLabels({ id, rooms: [room] } as unknown as PompeiiHouse, works)![0]!.name;
    assert.match(label, /\(Reconstructed\)/, id);
  }
});
