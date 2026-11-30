import * as React from "react";
import { sceneThumbnail } from "../worlds/manifest.ts";
import { skinExample } from "../workbench/inspector/index.ts";

import { skinPreviewUrl } from "../workbench/shared/index.ts";
import { skins } from "../worlds/contract/index.ts";

const scenes = { city: "Neighborhood", house: "Household", summit: "Summit hall" };

export function WorldCover({ project, kind, label }) {
  const host = React.useRef(null);
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    if (!project) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      setUrl(sceneThumbnail(project, kind));
    }, { rootMargin: "120px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [project, kind]);
  return <span ref={host} className={"world-cover " + kind} data-cover={kind}>
    {url ? <img src={url} alt={label ?? ((scenes[kind] || skins.get(kind).name) + " view of " + project.name)} draggable={false} />
      : <span className="cover-placeholder" aria-hidden="true" />}
  </span>;
}

export function SkinPreview({ id, architecture, caption = false, decorative = false }) {
  const example = React.useMemo(() => skinExample(id, architecture), [id, architecture]);
  if (!example) return null;
  const art = <WorldCover key={id} project={example.project} kind={id} label={decorative ? "" : example.label} />;
  return caption ? <figure className="skin-sample">{art}<figcaption>
    {example.caption}<SkinPreviewLink id={id} name={example.skin.name} architecture={architecture} />
  </figcaption></figure> : art;
}

export function SkinPreviewLink({ id, name, architecture }) {
  return <a className="skin-preview-link" href={skinPreviewUrl(id, location.href, architecture)} target="_blank" rel="noopener"
    aria-label={"Preview " + name + " skin in a new tab"}>Preview skin <span aria-hidden="true">↗</span></a>;
}
