// Removing a group from its Overview tab. An organization leaves with its groups and the people who belong only to it;
// any other group either moves its members up one level or, when asked, takes everyone inside it along.
import { dropNode, isOrganization, organizationRemoval, placeMembers, removeOrganization, type Society } from "@noopolis/model";

const people = (count: number): string => count + (count === 1 ? " person" : " people");

/** Removes the group and says what happened, for the message that offers Undo. */
export function removeGroup(society: Society, id: string, withPeople = false): string | undefined {
  const node = society.teams.find((group) => group.id === id);
  if (!node) return undefined;
  if (isOrganization(node)) {
    const gone = organizationRemoval(society, node.id).removedPeople.length;
    removeOrganization(society, node.id);
    return node.name + " removed" + (gone ? ", with " + people(gone) + " who belonged only to it." : ".");
  }
  const inside = withPeople ? placeMembers(society, node) : [];
  for (const person of society.people.filter((p) => inside.includes(p.id))) dropNode(society, person);
  dropNode(society, node);
  return inside.length ? node.name + " removed with its " + people(inside.length) + "." : node.name + " removed. Its members moved up one level.";
}
