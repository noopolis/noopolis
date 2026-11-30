import * as React from "react";
import { architectureKits, type SkinDefinition, type Society } from "@noopolis/model";
import { libraryDesign, registryTemplate } from "../../simulation/catalog/index.ts";
import { skins } from "../../worlds/contract/index.ts";
import { sceneThumbnail } from "../../worlds/manifest.ts";
import { skinPreviewUrl } from "../shared/index.ts";

export interface SkinExample { skin: SkinDefinition; project: Society; label: string; caption: string }

// The example world a skin is previewed with, in the chosen city architecture when the skin has one.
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

// The example picture under a skin choice in the project and group dialogs.
export function SkinSample({ skin: id, architecture }: { skin: string; architecture?: string | undefined }): React.JSX.Element {
  const example = skinExample(id, architecture);
  return (
    <figure className="skin-sample" hidden={!example}>
      <span className={example ? "world-cover " + id : "world-cover"} data-cover={example ? id : undefined}>
        <img alt={example?.label ?? ""} src={example ? sceneThumbnail(example.project, id) : undefined} />
      </span>
      <figcaption>
        <span>{example?.caption}</span>
        <a
          className="skin-preview-link"
          target="_blank"
          rel="noopener"
          href={example ? skinPreviewUrl(id, location.href, example.skin.architecture ? architecture : undefined) : undefined}
          aria-label={example ? "Preview " + example.skin.name + " skin in a new tab" : undefined}
        >
          Preview skin <span aria-hidden="true">↗</span>
        </a>
      </figcaption>
    </figure>
  );
}
