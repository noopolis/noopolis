// The record of one life, made once before the clock starts from this person's own profile.
// Words are pointers into the profile. Private text never stands in the record or the world log.
export type Field = "goal" | "role" | "story" | "memories" | `trait/${number}` | `tie/${number}` | `item/${number}`;
export type Words = readonly [field: Field, from: number, to: number];
export interface Who { words: Words; id?: string }
/** What kind of aim it is. The last three came with the second form: a wish for a thing or a state, an act that somebody else should do, and a refusal. */
export type How = "work" | "see" | "rest" | "avoid" | "keep" | "go" | "open" | "want" | "other" | "refuse";
export type Zone = "kitchen" | "living room" | "bedroom" | "bathroom";
export interface Aim {
  id: string;
  words: Words;
  how: How;
  known?: string;
  act?: Words;
  thing?: Words;
  need?: Words;
  worry?: Words;
  person?: Who & { role: "with" | "for" | "about" | "from" };
  place?: { words: Words; at: "home" | "work" | "shop" | "other"; zone?: Zone };
  time?: { words: Words; minute?: number; before?: boolean; daily?: boolean; part?: Part; every?: number; later?: true };
  hidden?: true;
  /** From here on the second form. What others can see of it, in plain words. */
  label?: string;
  /** It has to be done. Nobody said that it is wished for. */
  must?: true;
  /** What would bring a wished state nearer. */
  toward?: "quiet" | "company" | "rest";
  /** What this person does so that the other one acts. */
  way?: "ask" | "remind" | "wait";
  seconds?: number;
}
export const parts = { morning: [300, 720], midday: [690, 840], afternoon: [720, 1080], evening: [1050, 1380], night: [1260, 1680] } as const;
export type Part = keyof typeof parts;
export type Feeling = "care" | "worry" | "strain" | "owes" | "trust" | "joy";
export interface Worry { id: string; words: Words; weight: 1 | 2 | 3; who?: Who; aim?: string; hidden?: true }
export interface Bond { who: Who; tie?: string; feels: { feeling: Feeling; words: Words }[]; knows: Words[] }
export interface Thought { id: string; words: Words; who?: Who; hidden?: true }
export interface Habit { id: string; words: Words; minute?: number }
export interface Manner { talk: number; warmth: number; patience: number; words: Words[] }
export interface Life {
  form: "life-1" | "life-2";
  agent: string;
  reader: string;
  source: string;
  aims: Aim[];
  worries: Worry[];
  people: Bond[];
  mind: Thought[];
  habits: Habit[];
  manner: Manner;
  /** The person's own text says that nothing is planned. */
  free?: Words;
  /** Entries of the saved record that did not pass the check. */
  left?: number;
  digest: string;
}
/** All that a reader may see: this person's own profile, and the names of the people this person knows. */
export interface LifeProfile {
  id: string;
  name?: string;
  goal?: string;
  role?: string;
  story?: string;
  memories?: string;
  traits?: readonly string[];
  items?: readonly { label: string; kind: string; count: number }[];
  ties?: readonly { other: string; type: string; note?: string; strength?: number; inward?: true }[];
  /** Names as this person uses them. Only people in ties or known by sight. */
  names?: Readonly<Record<string, string>>;
  /** Other words this person has for somebody known: "Dad", "wife". */
  also?: Readonly<Record<string, string>>;
}
