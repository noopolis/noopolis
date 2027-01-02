import { hash } from "./society-bodies.ts";
import type { AgentState } from "./society-world-types.ts";

const actions = ["watch the surroundings", "stretch"];

/** No prop is needed. A doorstep and an open place both count. */
export function outdoorChoices(open: boolean, me: AgentState) {
  if (!open && !(me.outside && me.spot === "outside")) return [];
  return actions.filter(action => !me.sitting || action !== "stretch")
    .map(action => ({ thing: "surroundings", action }));
}

export function outdoorSeconds(action: string, speed: number, now: number) {
  const base = action === "stretch" ? 30 : 90;
  return base + hash(speed + "/" + action + "/" + now) % (2 * base);
}
