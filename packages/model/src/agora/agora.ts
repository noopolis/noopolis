// The square as one person finds it at a minute: every post they can see that the clock has reached, with the answers
// given by then and each post's reach. A view decides how people get there: a phone (Moltnet) in a modern city, their
// feet in Athens, where `near` says who stands in the square at that minute.
import type { Person, Society } from "../project/schema.ts";
import { audienceOf, canSee, sameSquare, type Near } from "./agora-square.ts";
import { seededSquare } from "./agora-seeded.ts";
import type { AgoraPost, SeenPost } from "./agora-types.ts";

/** What `viewer` finds in the square at `minute`, oldest first. `more` adds posts from outside the seeded day (a run's
 * own posts, a feature's posts); `near` replaces "stands in the post's square" for views where the square is a place. */
export function agoraView(s: Society, viewer: Person, minute: number, more: readonly AgoraPost[] = [], near: Near = sameSquare(s)): SeenPost[] {
  return [...seededSquare(s), ...more]
    .filter((post) => post.minute <= minute && canSee(s, viewer, post, near))
    .map((post) => ({ ...post, replies: post.replies.filter((r) => r.minute <= minute), reach: audienceOf(s, post, near).length }))
    .sort((a, b) => a.minute - b.minute || (a.tick ?? 0) - (b.tick ?? 0));
}
