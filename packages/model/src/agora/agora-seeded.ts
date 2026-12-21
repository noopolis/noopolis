// A mechanical person's day in the square: a post or two with a painted picture of where the day takes them, and a few
// answers from people who can see it. Everything is drawn from the society's id and the author's id, so the same seed
// always gives the same square. An LLM agent posts only what the run has it say.
import { isLlmAgent } from "../project/agent-body.ts";
import { seededDraw } from "../project/clothing.ts";
import { DAY_PART_ORDER, DAY_PARTS, type DayPart } from "../project/day-parts.ts";
import type { Person, Society } from "../project/schema.ts";
import { ANSWERS, CAPTIONS } from "./agora-lines.ts";
import { audienceOf, squareOf } from "./agora-square.ts";
import type { AgoraPost, AgoraReply, CardScene } from "./agora-types.ts";

// What a picture may show in each part of the day.
const SCENES: Readonly<Record<DayPart, readonly CardScene[]>> = {
  morning: ["cafe", "home", "street"], midday: ["food", "park", "work"], afternoon: ["street", "park", "water"], evening: ["sky", "water", "food"],
};
// The most answers one seeded post gets.
const MOST_ANSWERS = 2;

const choose = <T>(list: readonly T[], at: number): T => list[Math.min(list.length - 1, Math.floor(at * list.length))]!;

function answers(s: Society, post: AgoraPost, scene: CardScene): AgoraReply[] {
  const key = post.id + "/answers", draw = (k: string): number => seededDraw(s.id, key + "/" + k);
  const voices = audienceOf(s, post).filter((p) => !isLlmAgent(s, p));
  const count = Math.min(voices.length, Math.floor(draw("n") * (MOST_ANSWERS + 1))), lines = ANSWERS[scene];
  const first = Math.floor(draw("line") * lines.length);
  const out: AgoraReply[] = [];
  let minute = post.minute;
  for (let j = 0; j < count; j++) {
    const who = voices.splice(Math.floor(draw("who/" + j) * voices.length), 1)[0]!;
    minute += 3 + Math.floor(draw("gap/" + j) * 40);
    out.push({ id: `${post.id}:answer:${j}`, author: who.id, text: lines[(first + j) % lines.length]!, minute, source: "seeded" });
  }
  return out;
}

function postsOf(s: Society, author: Person): AgoraPost[] {
  if (isLlmAgent(s, author)) return [];
  const key = "post/" + author.id, draw = (k: string): number => seededDraw(s.id, key + "/" + k);
  const count = 1 + Math.floor(draw("n") * 2), first = Math.floor(draw("part") * DAY_PART_ORDER.length);
  return Array.from({ length: count }, (_, k): AgoraPost => {
    const part = DAY_PART_ORDER[(first + k * 2) % DAY_PART_ORDER.length]!, scene = choose(SCENES[part], draw(k + "/scene"));
    const [from, to] = DAY_PARTS[part], minute = Math.round(from + (to - from) * draw(k + "/at"));
    const post: AgoraPost = { id: `seed:${key}:${k}`, square: squareOf(s, author.id), author: author.id,
      text: choose(CAPTIONS[scene], draw(k + "/caption")), card: { scene, minute, seed: Math.floor(draw(k + "/card") * 1e9) },
      minute, source: "seeded", replies: [] };
    post.replies = answers(s, post, scene);
    return post;
  }).sort((a, b) => a.minute - b.minute);
}

const kept = new WeakMap<Society, AgoraPost[]>();

/** Every seeded post of the day in the society, oldest first. Worked out once per society object. */
export function seededSquare(s: Society): readonly AgoraPost[] {
  let posts = kept.get(s);
  if (!posts) kept.set(s, posts = s.people.flatMap((p) => postsOf(s, p)).sort((a, b) => a.minute - b.minute));
  return posts;
}
