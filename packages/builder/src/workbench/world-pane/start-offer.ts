// Classifies a newly opened simulation so the right optional, dismissible opening card appears (never a forced gate).
import { isSimulation, sceneLayout, type Society } from "@noopolis/model";
import { streetOnMap } from "../../worlds/contract/index.ts";

export type StartOfferKind = "city" | "metropolis" | "empty-town" | "robot-mind" | "none";

/** Which optional start card a newly created simulation uses, or "none" for focused stories and non-simulations. */
export function startOfferKind(project: Society): StartOfferKind {
  if (!isSimulation(project) || project.worldFocus) return "none";
  if (streetOnMap(project)) return "city";
  const layout = sceneLayout(project);
  if (layout === "metropolis") return "metropolis";
  if (layout !== "city") return "none";
  if (project.teams.length === 0 && project.people.length === 0) return "empty-town";
  if (project.people.length > 0 && project.people.every((person) => person.senses?.body === "robot")) return "robot-mind";
  return "none";
}
