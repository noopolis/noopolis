import type { AgentMindSpec } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

export type ScenePerson = Pick<AgentMindSpec, "id" | "name" | "role">;

/** Visible roles and actions at this place, including people who have no model or voice. */
export function sceneCast(world: World, agents: readonly ScenePerson[], id: string): string {
  const place = world.placeOf(id);
  if (!place) return "";
  const roles = place.setup.roles;
  const lines = agents.filter((agent) => world.placeOf(agent.id) === place).map((agent) => {
    const state = world.state.get(agent.id);
    const staff = world.isStaff(agent.id, place);
    const duty = roles ? (staff ? roles.staff : roles.visitor)
      : staff ? "staff, works here" : "";
    const making = world.making.find((task) => task.agent === agent.id && task.place === place.id);
    const activity = [
      state?.outside && "outside", state?.sitting && "sitting", state?.spot && "at " + state.spot,
      state?.waitingFor && "waiting for " + state.waitingFor, making && "preparing " + making.item.label,
    ].filter(Boolean).join(" ");
    const details = [agent.role, duty, activity].filter(Boolean).join(", ");
    return agent.name + (details ? " (" + details + ")" : "");
  });
  return "At " + place.name + " now: " + lines.join(". ") + ".";
}
