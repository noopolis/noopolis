// What a person does with their hands where they rest or stand at home (home-poses.ts holds the poses): read a book,
// tinker with a small appliance, play a video game, scroll a phone, show a meme on it or laugh at one, take a call,
// applaud, cheer or bang a pot at a window, or look out of it, wash up at the sink, set a curtain straight, eat at the table or only sit at it, sit back or lie down on the sofa; and in a
// red-light window, stand in the doorway, lean on its frame, fix her hair at the mirror, knock on the glass or chat
// through the door left ajar; and at a post, lean on the counter or a shelf, look out at the street, watch people or
// drink from their own flask (post-acts.ts). A home spot's rest tag carries it (home-place.ts). Looks only.
export const HOME_ACTS = ["read", "tinker", "game", "tv", "scroll", "meme", "laugh", "call", "applaud", "cheer", "pots", "window", "wash", "freshen", "linen", "curtain", "eat", "sit", "rest", "lie",
  "doorway", "lean", "mirror", "knock", "chat", "till", "shelf", "street", "watch", "flask"] as const;
export type HomeAct = (typeof HOME_ACTS)[number];

/** A home act read back from a loose value, or undefined. */
export const homeActOf = (value: unknown): HomeAct | undefined => HOME_ACTS.find((act) => act === value);

/** On the way from one act to the next in the same seat: what they did before, and how much of the way is done, 0 to 1. */
export interface ActShift { from: HomeAct; done: number }
export function actShiftOf(value: unknown): ActShift | undefined {
  if (!value || typeof value !== "object" || !("from" in value) || !("done" in value)) return undefined;
  const from = homeActOf(value.from), { done } = value;
  return from && typeof done === "number" && done >= 0 && done < 1 ? { from, done } : undefined;
}
