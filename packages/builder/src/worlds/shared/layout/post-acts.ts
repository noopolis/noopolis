// What somebody does while nothing is asked of them at the till, among the shelves or at a desk, by the words of the act:
// they lean on the counter, look out at the street, watch the shop, drink from their own flask, read, or use the
// phone. The body turns to the street where it can. Looks only.
import type { HomeAct } from "./home-acts.ts";
import type { HouseRoutineSpot } from "./house-routines.ts";
import { isMindControlled, mindHomeAction } from "./mind-home-spots.ts";
import type { Point3 } from "./interior-types.ts";

const ACTS: readonly (readonly [words: RegExp, act: HomeAct])[] = [
  [/\bphone\b/, "scroll"], [/^drink from the (?:thermos|flask|water bottle)$/, "flask"], [/^read\b/, "read"],
  [/^lean on the counter$/, "till"], [/^lean on the shelf$/, "shelf"],
  [/^look (?:out at the street|towards the door)$/, "street"], [/^(?:watch the people|keep an eye on people|look around)/, "watch"],
];
// What a desk is used for; whoever does none of it only sits there. A thought is nothing to see.
const AT_DESK = /^(?:write|pack|check|look something up|count|use|type)\b/;
export const postActOf = (action: string): HomeAct | undefined => ACTS.find(([words]) => words.test(action))?.[1];

/** The place of `agent` at work with what they do there now; whoever looks out turns to `door`. */
export function postSpot(spot: HouseRoutineSpot | undefined, agent: string, place: string, door: Point3 | undefined): HouseRoutineSpot | undefined {
  const does = mindHomeAction(agent, place)?.action ?? "", idle = isMindControlled(agent) && spot?.rest?.kind === "desk" && !AT_DESK.test(does);
  const act = postActOf(does) ?? (idle ? "sit" : undefined);
  if (!spot || !act) return spot;
  const out = act === "street" && door ? Math.atan2(door[2] - spot.at[2], door[0] - spot.at[0]) : undefined;
  if (spot.posture === "standing") return { ...spot, ...(out !== undefined && { heading: out }), rest: { ...spot.rest, kind: "stand", act } };
  const turn = out === undefined ? 0 : spot.heading - out;
  return { ...spot, rest: { kind: "chair", ...spot.rest, act, ...(turn && { look: Math.atan2(Math.sin(turn), Math.cos(turn)) }) } };
}
