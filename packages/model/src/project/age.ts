// How old a person is: an age in years when the design gives one, else an age group (`householdRole`). The group
// decides the day (a job or a school), the body size and the plain role a person reads as.
import type { Person } from "./schema.ts";

export const AGE_GROUPS = ["adult", "teen", "child"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export const AGE_GROUP_LABELS: Readonly<Record<AgeGroup, string>> = { adult: "Adult", teen: "Teen", child: "Child" };

export const isAgeGroup = (value: unknown): value is AgeGroup => (AGE_GROUPS as readonly unknown[]).includes(value);

/** The group an age in years falls in: under 13 a child, under 18 a teen, else an adult. */
export const groupOfAge = (age: number): AgeGroup => (age < 13 ? "child" : age < 18 ? "teen" : "adult");

/** A person's age group: from its age when set, else its household role, else an adult. */
export function ageGroup(person: Pick<Person, "age" | "householdRole">): AgeGroup {
  if (typeof person.age === "number") return groupOfAge(person.age);
  return isAgeGroup(person.householdRole) ? person.householdRole : "adult";
}

/** A child or a teen: goes to school, holds no job and does not go out alone at night. */
export const isMinor = (person: Pick<Person, "age" | "householdRole">): boolean => ageGroup(person) !== "adult";

/** How tall a body stands against an adult's: children and teens are drawn smaller. */
export const bodyScaleOf = (person: Pick<Person, "age" | "householdRole">): number =>
  ({ adult: 1, teen: 0.9, child: 0.77 })[ageGroup(person)];

/** Sets a person's age in years and the group it falls in; `undefined` clears the age and keeps the group. */
export function setAge(person: Person, age: number | undefined): void {
  if (age === undefined || !Number.isFinite(age)) {
    delete person.age;
    return;
  }
  person.age = Math.max(0, Math.min(120, Math.round(age)));
  person.householdRole = groupOfAge(person.age);
}

/** Sets a person's age group, dropping an age that falls in another group. */
export function setAgeGroup(person: Person, group: AgeGroup): void {
  person.householdRole = group;
  if (typeof person.age === "number" && groupOfAge(person.age) !== group) delete person.age;
}
