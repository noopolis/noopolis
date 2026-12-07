// The example world a skin is previewed with: the registry entry the skin names, dressed in the skin by the same
// edit applying it makes (setSkin), optionally on a chosen layout (setLayout): a world preset previews as its skin
// on its layout.
import { applyBlueprint, blueprintRegistry, knownBlueprint, knownLayout, setLayout, setSkin, type SkinDefinition, type Society } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import { previewTemplate } from "./presets.ts";
import { skinCoverId } from "./preset-summary.ts";
import { libraryDesign } from "./templates.ts";

export interface SkinExample { skin: SkinDefinition; project: Society; label: string; caption: string; coverId?: string | undefined }

function example(skin: SkinDefinition, layout: string | undefined, dress: (project: Society) => void): SkinExample | undefined {
  const design = libraryDesign(previewTemplate(skin.preview, layout));
  if (!design) return;
  const project = structuredClone(design);
  dress(project);
  return { skin, project, label: skin.name + " preview of " + project.name, caption: "Example · " + project.name, coverId: skinCoverId(skin.id) };
}

export function skinExample(id: string, layout?: string | null): SkinExample | undefined {
  const skin = skins.get(id);
  if (!skin) return;
  const chosen = layout && knownLayout(layout) ? layout : undefined;
  return example(skin, chosen ?? blueprintRegistry.get(id)?.layout, (project) => {
    if (chosen) {
      setSkin(project, project, id);
      setLayout(project, project, chosen);
    } else if (knownBlueprint(id)) applyBlueprint(project, project, id);
    else setSkin(project, project, id);
  });
}
