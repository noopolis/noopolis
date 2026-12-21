import { applyBlueprint, validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";

export function buenosAiresHousehold() {
  const project = validateSociety(registryDocument("society/scene-covid-couple"));
  applyBlueprint(project, project, "buenos-aires");
  project.mapArea = { area: "almagro" };
  return project;
}
