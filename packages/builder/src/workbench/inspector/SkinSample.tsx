import * as React from "react";
import { skinExample } from "../../simulation/catalog/index.ts";
import { skinPreviewUrl, useWorlds } from "../shared/index.ts";

// The example picture under a skin choice in the project and group dialogs, on the chosen layout.
export function SkinSample({ skin: id, layout }: { skin: string; layout?: string | undefined }): React.JSX.Element {
  const example = skinExample(id, layout), worlds = useWorlds();
  return (
    <figure className="skin-sample" hidden={!example}>
      <span className={example ? "world-cover " + id : "world-cover"} data-cover={example ? id : undefined}>
        <img alt={example?.label ?? ""} src={example && worlds ? worlds.sceneThumbnail(example.project, id) : undefined} />
      </span>
      <figcaption>
        <span>{example?.caption}</span>
        <a
          className="skin-preview-link"
          target="_blank"
          rel="noopener"
          href={example ? skinPreviewUrl(id, location.href, layout) : undefined}
          aria-label={example ? "Preview " + example.skin.name + " skin in a new tab" : undefined}
        >
          Preview skin <span aria-hidden="true">↗</span>
        </a>
      </figcaption>
    </figure>
  );
}
