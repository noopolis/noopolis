// The Agora: the public square, as old as Athens. Anyone may post there; the people near the square and those who
// follow the author see it, answer it, and how many can see it is its reach. Nothing here knows how a post travels:
// in a modern city the square lives in a phone (Moltnet carries it), in ancient Athens it is a real place where people
// speak in person. Those are views on top of these shapes.

/** The square's name, as people in the world know it. */
export const AGORA = "Agora";

/** A painted picture a post may show: a scene of the city at a minute, drawn from blocks of colour, never a photo. */
export type CardScene = "street" | "cafe" | "park" | "water" | "home" | "food" | "sky" | "work" | "meme";
export interface AgoraCard { scene: CardScene; minute: number; seed: number }

/** An answer to a post, by a person of the society. `minute` is the minute of the day it was given. */
export interface AgoraReply { id: string; author: string; text: string; minute: number; tick?: number; source: string }

/** A post in a square. `square` is where it was made (the author's district); `source` says who wrote it: "seeded"
 * for a mechanical person's day, "run" for a run's own words, else the id of the feature that added it. */
export interface AgoraPost {
  id: string;
  square: string;
  author: string;
  text: string;
  card?: AgoraCard;
  minute: number;
  tick?: number;
  source: string;
  replies: AgoraReply[];
}

/** A post as one person finds it in the square at a moment: only the replies given by then, and its reach (how many
 * people of the society can see it, the author left out). */
export interface SeenPost extends AgoraPost { reach: number }
