// The example world a skin is previewed with: the registry entry the skin names, dressed in the skin by the same
// edit applying it makes (setSkin), optionally on a chosen layout (setLayout): a world preset previews as its skin
// on its layout.
import { knownLayout, setLayout, setSkin, type SkinDefinition, type Society } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import { registryTemplate } from "./presets.ts";
import { libraryDesign } from "./templates.ts";

export interface SkinExample { skin: SkinDefinition; project: Society; label: string; caption: string }

function example(skin: SkinDefinition, dress: (project: Society) => void): SkinExample | undefined {
  const design = libraryDesign(registryTemplate(skin.preview));
  if (!design) return;
  const project = structuredClone(design);
  dress(project);
  return { skin, project, label: skin.name + " preview of " + project.name, caption: "Example · " + project.name };
}

export function skinExample(id: string, layout?: string | null): SkinExample | undefined {
  const skin = skins.get(id);
  if (!skin) return;
  return example(skin, (project) => {
    setSkin(project, project, id);
    if (layout && knownLayout(layout)) setLayout(project, project, layout);
  });
}
