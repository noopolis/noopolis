import type { TravelReceipt } from "../src/simulation/live/index.ts";
import { placeName, type AgentMindSpec, type BodyAction, type BodyGo, type WorldView } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

type Trip = Extract<BodyAction, { kind: "go" | "board" }>;

/** The next frame, rather than the command itself, tells us whether the world
 * accepted a trip. Ignore old or replayed replies after a new request. */
export function travelFeedback(world: World, view: WorldView, blocked: (id: string, note: string) => void) {
  const pending = new Map<string, { actId: string; action: Trip }>();
  const last = new Map<string, string>();
  function submit(spec: AgentMindSpec, action: BodyAction, actId: string): BodyGo | undefined {
    if (action.kind !== "go" && action.kind !== "board") return;
    const agent = spec.id;
    const route = action.kind === "board" ? { action: "board" as const, line: action.line, ...(action.stop && { stop: action.stop }) }
      : { to: action.to, ...(view.where(agent).moving && { replan: true as const }), ...(action.with?.length && { with: action.with }) };
    if (spec.body === "llm") {
      pending.set(agent, { actId, action });
      world.log("trip-request", { agent, mode: action.kind, actId, ...route });
    }
    return { act_id: actId, ...route };
  }
  function settle(receipts: readonly TravelReceipt[] | undefined, release: (id: string) => void) {
    if (!receipts?.length || !pending.size) return;
    const byId = new Map(receipts.map(r => [r.actId, r]));
    for (const [agent, { actId, action }] of pending) {
      const reply = byId.get(actId);
      if (!reply) continue;
      pending.delete(agent);
      world.log("trip-result", { agent, actId, accepted: reply.accepted, ...(reply.code && { code: reply.code }) });
      if (reply.accepted) {
        if (action.kind === "go") world.walkWith(agent, action.to, action.with);
        continue;
      }
      if (last.get(agent) === action.text) last.delete(agent);
      if (action.kind === "go") release(agent);
      const here = view.where(agent);
      const target = action.kind === "go" ? "reach " + placeName(view, action.to) : "board that line";
      const note = "You couldn't " + target + " that way." + (here.moving && here.to
        ? " You're still heading to " + placeName(view, here.to) + "." : "");
      blocked(agent, note);
      world.notify(agent, note, "blocked action");
    }
  }
  return { last, submit, settle };
}
