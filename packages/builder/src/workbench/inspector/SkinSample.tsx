import * as React from "react";
import { skinExample } from "../../simulation/catalog/index.ts";
import { sceneThumbnail } from "../../worlds/manifest.ts";
import { skinPreviewUrl } from "../shared/index.ts";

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
