// The example world a skin is previewed with: the registry entry the skin names, in the chosen city
// architecture when the skin has one.
import { architectureKits, type SkinDefinition, type Society } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import { registryTemplate } from "./presets.ts";
import { libraryDesign } from "./templates.ts";

export interface SkinExample { skin: SkinDefinition; project: Society; label: string; caption: string }

export function skinExample(id: string, architecture?: string | null): SkinExample | undefined {
  const skin = skins.get(id);
  if (!skin) return;
  const template = registryTemplate(skin.preview);
  const design = libraryDesign(template);
  if (!design) return;
  const project = skin.architecture && architecture && Object.hasOwn(architectureKits, architecture)
    ? { ...design, cityArchitecture: architecture } : design;
  return { skin, project, label: skin.name + " preview of " + project.name, caption: "Example · " + project.name };
}
