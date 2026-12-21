// Data guard: a record field that holds no value must say why. A bare "unknown" or "not applicable" is rejected.
// Reads only the record store, so it runs in milliseconds and is the guard that failed to exist at 6650483ba.
import assert from "node:assert/strict";
import { test } from "vitest";
import { RECORD_TEXT_FIELDS, SACRED_RECORDS, type SacredRecord } from "./pompeii-sacred-records.ts";

const BARE = /^(unknown|not known|not applicable|n\/a|none|nothing|uncertain)\W*$/i;
const LEADING = /^(unknown|not applicable|not known|uncertain)\b/i;
const WITH_REASON = /^(unknown|not applicable|not known|uncertain)[^:.]{0,20}:\s*\S.{9,}/i;

/** Fields whose text is a placeholder without a reason, as "record.field: text" lines. */
function fieldsWithoutReason(records: readonly SacredRecord[]): string[] {
  const out: string[] = [];
  for (const r of records) {
    for (const field of RECORD_TEXT_FIELDS) {
      const text = r[field].trim();
      if (BARE.test(text) || (LEADING.test(text) && !WITH_REASON.test(text))) out.push(`${r.id}.${field}: "${text}"`);
    }
  }
  return out;
}

test("no record field is a bare unknown or not applicable: each says why", () => {
  assert.deepEqual(fieldsWithoutReason(SACRED_RECORDS), []);
});

test("the reason rule rejects the placeholders it is meant to reject", () => {
  const fake = (text: string): SacredRecord => ({ ...SACRED_RECORDS[0]!, material: text });
  for (const bad of ["unknown", "Unknown", "not applicable", "unknown.", "unknown. Model marble", "Not known", "none", "unknown: n/a"]) {
    assert.equal(fieldsWithoutReason([fake(bad)]).length, 1, bad);
  }
  for (const good of ["unknown: no source read gives this. Model marble", "not applicable: a floor has no pose", "Marble"]) {
    assert.equal(fieldsWithoutReason([fake(good)]).length, 0, good);
  }
});
