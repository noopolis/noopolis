// Who stands in which square and who follows whom. A person's square is their home's district (the society's own
// square when they have no home there); they follow everyone they are tied to, live with or belong to a group with.
// Both are pure in the society, so they are worked out once per society object.
import type { Person, Society } from "../project/schema.ts";
import type { AgoraPost } from "./agora-types.ts";

interface Squares { square: Map<string, string>; follows: Map<string, Set<string>> }
const kept = new WeakMap<Society, Squares>();

function squaresOf(s: Society): Squares {
  const found = kept.get(s);
  if (found) return found;
  const fallback = s.rootGroupId ?? s.id, square = new Map<string, string>(), follows = new Map<string, Set<string>>();
  const tie = (a: string, b: string): void => {
    if (a === b) return;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      const set = follows.get(x) ?? new Set<string>();
      set.add(y);
      follows.set(x, set);
    }
  };
  for (const person of s.people) {
    const home = s.teams.find((t) => t.groupType === "Household" && person.teamIds.includes(t.id));
    square.set(person.id, home?.parentId ?? fallback);
  }
  for (const team of s.teams) {
    if (team.groupType === "Circle" || team.id === s.rootGroupId) continue;
    const members = s.people.filter((p) => p.teamIds.includes(team.id)).map((p) => p.id);
    for (const a of members) for (const b of members) tie(a, b);
  }
  const people = new Set(s.people.map((p) => p.id));
  for (const relation of s.relations) if (people.has(relation.from) && people.has(relation.to)) tie(relation.from, relation.to);
  const made = { square, follows };
  kept.set(s, made);
  return made;
}

/** The square a person stands in: their home's district, else the society's own. */
export const squareOf = (s: Society, person: string): string => squaresOf(s).square.get(person) ?? s.rootGroupId ?? s.id;

/** The people a person follows in the square. */
export const followsOf = (s: Society, person: string): ReadonlySet<string> => squaresOf(s).follows.get(person) ?? new Set<string>();

/** Whether `viewer` is near a post. Here: they stand in its square. A view where the square is a place (Athens) passes
 * its own test instead: who is there at that minute. */
export type Near = (viewer: Person, post: AgoraPost) => boolean;
export const sameSquare = (s: Society): Near => (viewer, post) => squareOf(s, viewer.id) === post.square;

/** Whether `viewer` can see `post`: it is theirs, they follow its author, or they are near it. */
export const canSee = (s: Society, viewer: Person, post: AgoraPost, near: Near = sameSquare(s)): boolean =>
  post.author === viewer.id || followsOf(s, viewer.id).has(post.author) || near(viewer, post);

/** Everyone of the society, the author left out, who can see the post. */
export const audienceOf = (s: Society, post: AgoraPost, near: Near = sameSquare(s)): Person[] =>
  s.people.filter((p) => p.id !== post.author && canSee(s, p, post, near));
