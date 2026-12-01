// A still picture of a project in one skin, drawn when it scrolls into view, and a skin's example picture.
import * as React from "react";
import type { SkinDefinition, Society } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import { skinPreviewUrl } from "./routes.ts";
import { withWorlds } from "./worlds.ts";

const scenes: Partial<Record<string, string>> = { city: "Neighborhood", house: "Household", summit: "Summit hall" };

export interface WorldCoverProps { project: Society | undefined; kind: string; label?: string | undefined }

export function WorldCover({ project, kind, label }: WorldCoverProps): React.JSX.Element {
  const host = React.useRef<HTMLSpanElement>(null);
  const [url, setUrl] = React.useState("");
  React.useEffect(() => {
    const target = host.current;
    if (!project || !target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      withWorlds((worlds) => setUrl(worlds.sceneThumbnail(project, kind)));
    }, { rootMargin: "120px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [project, kind]);
  return <span ref={host} className={"world-cover " + kind} data-cover={kind}>
    {url && project ? <img src={url} alt={label ?? ((scenes[kind] || skins.get(kind)?.name) + " view of " + project.name)} draggable={false} />
      : <span className="cover-placeholder" aria-hidden="true" />}
  </span>;
}

// The example world a skin is previewed with. simulation/catalog's skinExample finds it; this barrel never
// imports the catalog, whose registry loader is Node-only when a test bundles shared modules.
export interface SkinPreviewExample { skin: SkinDefinition; project: Society; label: string; caption: string }
export type FindSkinExample = (id: string, architecture?: string) => SkinPreviewExample | undefined;

export interface SkinPreviewProps {
  id: string;
  findExample: FindSkinExample;
  architecture?: string | undefined;
  caption?: boolean;
  decorative?: boolean;
}

export function SkinPreview({ id, findExample, architecture, caption = false, decorative = false }: SkinPreviewProps): React.JSX.Element | null {
  const example = React.useMemo(() => findExample(id, architecture), [findExample, id, architecture]);
  if (!example) return null;
  const art = <WorldCover key={id} project={example.project} kind={id} label={decorative ? "" : example.label} />;
  return caption ? <figure className="skin-sample">{art}<figcaption>
    {example.caption}<SkinPreviewLink id={id} name={example.skin.name} architecture={architecture} />
  </figcaption></figure> : art;
}

export function SkinPreviewLink({ id, name, architecture }: { id: string; name: string; architecture?: string | undefined }): React.JSX.Element {
  return <a className="skin-preview-link" href={skinPreviewUrl(id, location.href, architecture)} target="_blank" rel="noopener"
    aria-label={"Preview " + name + " skin in a new tab"}>Preview skin <span aria-hidden="true">↗</span></a>;
}
