// What a person does with their hands where they rest or stand at home (home-poses.ts holds the poses): read a book,
// tinker with a small appliance, play a video game, scroll a phone, show a meme on it or laugh at one, take a call,
// applaud or look out at a window, wash up at the sink, set a curtain straight. A home spot's rest tag carries it (home-place.ts). Looks only.
export const HOME_ACTS = ["read", "tinker", "game", "scroll", "meme", "laugh", "call", "applaud", "window", "wash", "curtain"] as const;
export type HomeAct = (typeof HOME_ACTS)[number];

/** A home act read back from a loose value, or undefined. */
export const homeActOf = (value: unknown): HomeAct | undefined => HOME_ACTS.find((act) => act === value);
