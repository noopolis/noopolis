import * as React from "react";
import { sceneThumbnail } from "../scene-thumbnail.js";
import { skinExample } from "../skin-preview.js";

const scenes = { city: "Neighborhood", house: "Household", building: "Office building", summit: "Summit hall" };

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
    {url ? <img src={url} alt={label ?? (scenes[kind] + " view of " + project.name)} draggable={false} />
      : <span className="cover-placeholder" aria-hidden="true" />}
  </span>;
}

export function SkinPreview({ id, caption = false, decorative = false }) {
  const example = React.useMemo(() => skinExample(id), [id]);
  if (!example) return null;
  const art = <WorldCover key={id} project={example.project} kind={id} label={decorative ? "" : example.label} />;
  return caption ? <figure className="skin-sample">{art}<figcaption>{example.caption}</figcaption></figure> : art;
}
