// Where a live agent stands or walks this frame, from the anchors the live locators give back.
import { mix, routePoint, type LiveAgent } from "../../core/live-frame.ts";
import type { Point3 } from "../../core/points.ts";
import type { WalkPose } from "./indoor-walk.ts";
import type { Anchor, Located, Placed } from "./live-anchor-types.ts";

// Where a locator puts an agent: the anchors the live locators give back.
export type PlacePose = Placed;
export type { Anchor, Located };
// What the walk adds to a place when an agent is travelling.
type Loose<T> = { [K in keyof T]?: T[K] | undefined };
export type AgentPose = Loose<Omit<Placed, "offstage">> & Partial<Pick<WalkPose, "stride" | "scale" | "surface">> &
  { id: string; moving: boolean; offstage?: true | undefined; trail?: Point3[]; footFlow?: string | undefined };
type Step = Omit<AgentPose, "id" | "moving">;

// A place an agent can be drawn at: an anchor that has a point, with only the fields a point carries.
const placed = (anchor: Anchor): Placed | undefined => (anchor.offstage ? anchor.at && { at: anchor.at } : anchor);

// Where an agent is now. A trip between buildings leaves by one door and enters by the other.
export function agentPose(agent: LiveAgent, locate: Located): AgentPose {
  if (agent.offstage) return { id: agent.id, offstage: true, moving: false };
  if (!agent.moving) {
    const here = locate(agent.place, agent.id);
    return { ...here, id: agent.id, moving: false };
  }
  const from = locate(agent.from, agent.id),
    to = locate(agent.to, agent.id);
  const t = agent.progress ?? 0,
    id = agent.id;
  if (agent.awaitingEntry && !agent.at)
    return { ...from, id, moving: false, trail: [] };
  const a = placed(from), b = placed(to);
  if (!a || !b) return { id, offstage: true, moving: false };
  if (a.indoor && a.inside && a.inside.id === b.inside?.id) {
    const route = a.indoor(a, b);
    const native = agent.physicalWalk && agent.at && route.observed(agent.at, 1, true);
    return { ...(native || route(t)), id, door: a.door, moving: true, seated: false, trail: [] };
  }
  const along = (u: number): Step => {
    if (a.inside && b.inside && a.inside.id === b.inside.id)
      return { at: routePoint(a.at, b.at, u, agent.bend), inside: u < 0.5 ? a.inside : b.inside, door: a.door };
    const lead = a.inside ? 0.14 : 0,
      tail = b.inside ? 0.14 : 0;
    const start = a.door || a.at,
      end = b.door || b.at;
    if (u < lead) return a.indoor ? { ...a.indoor(a)(u / lead), door: a.door } :
      { at: mix(a.at, start, u / lead), inside: a.inside, door: a.door };
    if (u > 1 - tail) return b.indoor ? { ...b.indoor(undefined, b)((u - 1 + tail) / tail), door: b.door } :
      { at: mix(end, b.at, (u - 1 + tail) / tail), inside: b.inside, door: b.door };
    return { at: routePoint(start, end, (u - lead) / (1 - lead - tail), agent.bend) };
  };
  const trail = [0.045, 0.09, 0.135].map((back) => along(Math.max(0, t - back))).filter((p) => !p.inside);
  return { ...along(t), id, moving: true, seated: false, trail: trail.flatMap((p) => (p.at ? [p.at] : [])) };
}
