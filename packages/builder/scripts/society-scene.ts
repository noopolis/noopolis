import type { AgentMindSpec } from "./society-bodies.ts";
import { activityPhrase } from "./society-focus.ts";
import type { World } from "./society-world.ts";

export type ScenePerson = Pick<AgentMindSpec, "id" | "name" | "role">;

/** Visible roles and actions at this place, including people who have no model or voice. */
export function sceneCast(world: World, agents: readonly ScenePerson[], id: string, activityOf?: (agentId: string) => string | undefined): string {
  const place = world.placeOf(id);
  if (!place) return "";
  const roles = place.setup.roles;
  const here = agents.filter((agent) => world.placeOf(agent.id) === place);
  const describe = (agent: ScenePerson): string => {
    const state = world.state.get(agent.id);
    const staff = world.isStaff(agent.id, place);
    const duty = roles ? (staff ? roles.staff : roles.visitor)
      : staff ? "staff, works here" : "";
    const making = world.making.find((task) => task.agent === agent.id && task.place === place.id);
    const homeAct = activityPhrase(activityOf?.(agent.id));
    const activity = [
      homeAct, state?.outside && "outside", !homeAct && state?.sitting && "sitting", state?.spot && "at " + state.spot,
      state?.waitingFor && "waiting for " + state.waitingFor, making && "preparing " + making.item.label,
    ].filter(Boolean).join(", ");
    const details = [agent.role, duty, activity].filter(Boolean).join(", ");
    return agent.name + (details ? " (" + details + ")" : "");
  };
  const self = here.find((agent) => agent.id === id);
  const others = here.filter((agent) => agent.id !== id).map(describe);
  return [self && "Your role here: " + describe(self) + ".", others.length
    ? "With you at " + place.name + ": " + others.join(". ") + "."
    : "You are alone at " + place.name + "."].filter(Boolean).join(" ");
}
