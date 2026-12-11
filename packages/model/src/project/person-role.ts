// The role a person reads as on the canvas, in lists and in a mind's brief. A role typed in stands; a household's
// starting one ("Resident") or none says less than the person's age and workplace, so those name them: a child or
// teen as such, an adult by their job there (Baker, Teacher), else a Parent at a home with children, else a Resident.
import { isMinor, ageGroup } from "./age.ts";
import type { Person, Society } from "./schema.ts";
import { suggestRole } from "./suggested-names.ts";
import { livesAt, worksAt } from "./whereabouts.ts";

const STAND_INS = new Set(["", "resident", "member", "parent", "child", "teen"]);

/** Whether a person's role is only a stand-in their age and workplace can name better. */
export const isStandInRole = (role: string): boolean => STAND_INS.has(role.trim().toLowerCase());

/** The job `person` reads as: their own, else one their age, work and home give them. */
export function jobOf(s: Society, person: Person): string {
  if (!isStandInRole(person.role)) return person.role.trim();
  const group = ageGroup(person);
  if (group !== "adult") return group === "teen" ? "Teen" : "Child";
  const work = worksAt(s, person);
  if (work) {
    // Staff with stand-in roles share out the place's roles in project order: the first runs it, the rest differ.
    const staff = s.people.filter((p) => !isMinor(p) && worksAt(s, p)?.id === work.id), taken: string[] = [];
    for (const p of staff) {
      const role = isStandInRole(p.role) ? suggestRole("Organization", { use: work.buildingUse, name: work.name }, taken, () => 0) : p.role;
      if (p.id === person.id) return role;
      taken.push(role);
    }
  }
  const home = livesAt(s, person);
  return home && s.people.some((p) => isMinor(p) && livesAt(s, p)?.id === home.id) ? "Parent" : "Resident";
}
