import assert from "node:assert/strict";
import { test } from "vitest";
import { ageGroup, bodyScaleOf, groupOfAge, isMinor, setAge, setAgeGroup } from "./age.ts";
import type { Person } from "./schema.ts";

const person = (extra: Partial<Person> = {}): Person =>
  ({ id: "sem", name: "Sem Smit", role: "", story: "", goal: "", instructions: "", teamIds: [], tools: [], ...extra });

test("an age falls in its group: a child under 13, a teen under 18, else an adult", () => {
  assert.deepEqual([4, 12, 13, 17, 18, 70].map(groupOfAge), ["child", "child", "teen", "teen", "adult", "adult"]);
});

test("a person's group follows its age first, then its household role, else an adult", () => {
  assert.equal(ageGroup(person()), "adult");
  assert.equal(ageGroup(person({ householdRole: "teen" })), "teen");
  assert.equal(ageGroup(person({ householdRole: "adult", age: 14 })), "teen");
  assert.ok(isMinor(person({ householdRole: "teen" })) && isMinor(person({ householdRole: "child" })));
  assert.ok(!isMinor(person({ householdRole: "adult" })));
});

test("children and teens get smaller bodies than adults", () => {
  const adult = bodyScaleOf(person()), teen = bodyScaleOf(person({ age: 15 })), child = bodyScaleOf(person({ age: 8 }));
  assert.ok(child < teen && teen < adult);
});

test("setting an age sets the group, and a group that does not fit drops the age", () => {
  const sem = person();
  setAge(sem, 14);
  assert.equal(sem.householdRole, "teen");
  setAgeGroup(sem, "child");
  assert.equal(sem.age, undefined);
  setAge(sem, 9);
  setAgeGroup(sem, "child");
  assert.equal(sem.age, 9, "an age that fits stays");
});
