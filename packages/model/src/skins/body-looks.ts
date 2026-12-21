// Body looks: the body a person or agent wears in a world. Looks only: a look changes how a body is drawn and how
// its walk or move is animated, never where it goes, how fast, or what the session compiles. Without a choice every
// body is today's robot. A world may pick a mix (shares of looks or whole families) and a person may wear one look
// of their own. Engines draw one model per look id and never ask which skin or world they are in.
import { z } from "zod";

// The families a Library groups looks by, and a mix may name to spread over all their looks.
export const bodyFamilyIds = ["robots", "people", "dogs", "cats", "animals"] as const;
export type BodyFamilyId = (typeof bodyFamilyIds)[number];

// How a body moves, as the Library describes it. Engines map each to their own animation.
export const bodyMotionIds = ["walks", "strides", "trots", "hovers", "glides", "rolls", "scuttles", "hops", "waddles", "clanks", "works"] as const;
export type BodyMotion = (typeof bodyMotionIds)[number];

export const bodyLookIds = [
  // Today's robot, the default everywhere.
  "robot",
  // More robots, all original designs.
  "coffee-bot", "counter-bot", "robot-dog", "vacuum-bot", "delivery-bot", "drone", "android", "tin-bot", "hexapod", "patrol-bot",
  // People of every age, build, skin tone and dress, with simple faces.
  "person",
  // Pets.
  "dog", "cat",
  // Animals seen in real European cities.
  "pigeon", "duck", "gull", "horse",
] as const;
export type BodyLookId = (typeof bodyLookIds)[number];

export interface BodyLook {
  readonly id: BodyLookId;
  readonly name: string;
  readonly family: BodyFamilyId;
  readonly motion: BodyMotion;
  readonly description: string;
  // How common it is within its family when a mix names the whole family (1 unless set; 0 only when chosen by hand).
  readonly weight?: number;
}

export const bodyLooks: readonly BodyLook[] = [
  { id: "robot", name: "Classic robot", family: "robots", motion: "walks", description: "Today's Noopolis robot: a boxy body, a helmet head and a lit face screen. The default look of every world." },
  { id: "coffee-bot", name: "Coffee machine robot", family: "robots", motion: "glides", description: "An espresso machine on a wheeled base, with a cup tray, two small arms and a steaming spout." },
  { id: "counter-bot", name: "Counter barista robot", family: "robots", motion: "works", weight: 0, description: "A barista robot built into a cafe counter: a fixed column with a sensor head and two jointed arms that grind, tamp, pull shots, steam milk and set cups on the pass. It never walks; only its arms and head move." },
  { id: "robot-dog", name: "Robot dog", family: "robots", motion: "trots", description: "A four-legged walking robot with a sensor head, jointed legs and a lit spine." },
  { id: "vacuum-bot", name: "Vacuum robot", family: "robots", motion: "glides", description: "A low round cleaning robot with a bumper, a sensor turret and spinning side brushes." },
  { id: "delivery-bot", name: "Delivery robot", family: "robots", motion: "rolls", description: "A six-wheeled sidewalk courier with a cargo lid and a tall flag." },
  { id: "drone", name: "Drone", family: "robots", motion: "hovers", description: "A four-rotor drone that floats at head height with a camera pod and running lights." },
  { id: "android", name: "Android", family: "robots", motion: "strides", description: "A slim humanoid robot with jointed limbs, a smooth face plate and a glowing chest core." },
  { id: "tin-bot", name: "Tin robot", family: "robots", motion: "clanks", description: "A riveted wind-up toy robot with a dial chest, bolt ears and a key in its back." },
  { id: "hexapod", name: "Hexapod", family: "robots", motion: "scuttles", description: "A six-legged crawler robot with a round shell and a sensor eye bar." },
  { id: "patrol-bot", name: "Patrol robot", family: "robots", motion: "glides", description: "A tall egg-shaped security robot with a light ring and a camera band." },
  { id: "person", name: "People", family: "people", motion: "walks", description: "Tiny people with simple faces: children, adults and elders of every build and skin tone, in everyday clothes." },
  { id: "dog", name: "Dogs", family: "dogs", motion: "trots", description: "Retrievers, shepherds, terriers and spaniels in their own coats, with wagging tails." },
  { id: "cat", name: "Cats", family: "cats", motion: "trots", description: "Black, ginger, grey tabby and white cats with upright tails." },
  { id: "pigeon", name: "Pigeon", family: "animals", motion: "hops", weight: 4, description: "A city pigeon in grey and green, bobbing its head as it walks." },
  { id: "duck", name: "Duck", family: "animals", motion: "waddles", weight: 2, description: "A mallard duck from the canals, waddling side to side." },
  { id: "gull", name: "Gull", family: "animals", motion: "hops", weight: 2, description: "A white herring gull with grey wings and a yellow bill." },
  { id: "horse", name: "Horse", family: "animals", motion: "trots", description: "A bay or grey horse with a dark mane, as mounted police and carriages keep them." },
];

export const bodyFamilies: readonly { id: BodyFamilyId; name: string }[] = [
  { id: "robots", name: "Robots" }, { id: "people", name: "People" }, { id: "dogs", name: "Dogs" },
  { id: "cats", name: "Cats" }, { id: "animals", name: "Animals" },
];

const lookById = new Map(bodyLooks.map((look) => [look.id, look]));
export const bodyLook = (id: BodyLookId): BodyLook => lookById.get(id)!;
export const isBodyLookId = (value: unknown): value is BodyLookId => typeof value === "string" && lookById.has(value as BodyLookId);
export const isBodyFamilyId = (value: unknown): value is BodyFamilyId => bodyFamilyIds.includes(value as BodyFamilyId);
export const familyLooks = (family: BodyFamilyId): BodyLookId[] => bodyLooks.filter((look) => look.family === family).map((look) => look.id);

export const bodyLookIdSchema = z.enum(bodyLookIds);
// One part of a world's mix: a look, or a family spread evenly over its looks, and its share of everyone.
export const bodyMixEntrySchema = z.strictObject({
  look: z.enum([...bodyLookIds, ...bodyFamilyIds]),
  share: z.number().finite().min(0).max(1),
});
export type BodyMixEntry = z.infer<typeof bodyMixEntrySchema>;
// The looks a world's population wears. Shares are relative; a person's own look overrides the mix.
export const bodyLooksSchema = z.strictObject({
  mix: z.array(bodyMixEntrySchema).max(24),
});
export type BodyLooks = z.infer<typeof bodyLooksSchema>;

// Ready mixes a world can start from.
export const bodyMixPresets: readonly { id: string; name: string; mix: readonly BodyMixEntry[] }[] = [
  { id: "robots", name: "All robots", mix: [{ look: "robot", share: 1 }] },
  { id: "everyday", name: "Everyday city", mix: [{ look: "people", share: .7 }, { look: "dogs", share: .2 }, { look: "robots", share: .1 }] },
  { id: "people", name: "Only people", mix: [{ look: "people", share: 1 }] },
  { id: "robot-city", name: "Robot city", mix: [{ look: "robots", share: .9 }, { look: "robot-dog", share: .1 }] },
  { id: "park-day", name: "Park day", mix: [{ look: "people", share: .55 }, { look: "dogs", share: .25 }, { look: "cats", share: .05 }, { look: "animals", share: .15 }] },
];
