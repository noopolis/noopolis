// A still picture of a project in one skin: prefers a lazily loaded real capture when available and
// falls back to the drawn thumbnail when no capture exists or an image fails to load.
import * as React from "react";
import type { SkinDefinition, Society } from "@noopolis/model";
import { skins } from "../../worlds/contract/index.ts";
import { coverUrl, skinPreviewUrl } from "./routes.ts";
import { withWorlds } from "./worlds.ts";
import { Icon } from "../../ui/components.ts";

const scenes: Partial<Record<string, string>> = { city: "Neighborhood", house: "Household", summit: "Summit hall" };

export interface WorldCoverProps {
  project: Society | undefined;
  kind: string;
  label?: string | undefined;
  coverId?: string | undefined;
}

export function WorldCover({ project, kind, label, coverId }: WorldCoverProps): React.JSX.Element {
  const host = React.useRef<HTMLSpanElement>(null);
  const [url, setUrl] = React.useState("");
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    setFailed(false);
  }, [coverId]);

  const useCapture = Boolean(coverId && !failed);
  const alt = label ?? ((scenes[kind] || skins.get(kind)?.name || "World") + (project ? " view of " + project.name : " view"));

  React.useEffect(() => {
    if (useCapture) return;
    const target = host.current;
    if (!project || !target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      withWorlds((worlds) => setUrl(worlds.sceneThumbnail(project, kind)));
    }, { rootMargin: "120px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [project, kind, useCapture]);

  if (useCapture && coverId) {
    return (
      <span ref={host} className={"world-cover is-capture " + kind} data-cover={kind} data-cover-source="capture">
        <img
          src={coverUrl(coverId)}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  return (
    <span ref={host} className={"world-cover " + kind} data-cover={kind} data-cover-source="drawn">
      {url && project
        ? <img src={url} alt={alt} draggable={false} />
        : <span className="cover-placeholder" aria-hidden="true" />}
    </span>
  );
}

// The example world a skin is previewed with. simulation/catalog's skinExample finds it; this barrel never
// imports the catalog, whose registry loader is Node-only when a test bundles shared modules.
export interface SkinPreviewExample {
  skin: SkinDefinition;
  project: Society;
  label: string;
  caption: string;
  coverId?: string | undefined;
}
export type FindSkinExample = (id: string, layout?: string) => SkinPreviewExample | undefined;

export interface SkinPreviewProps {
  id: string;
  findExample: FindSkinExample;
  layout?: string | undefined;
  caption?: boolean;
  decorative?: boolean;
}

export function SkinPreview({ id, findExample, layout, caption = false, decorative = false }: SkinPreviewProps): React.JSX.Element | null {
  const example = React.useMemo(() => findExample(id, layout), [findExample, id, layout]);
  if (!example) return null;
  const art = (
    <WorldCover
      key={id}
      project={example.project}
      kind={id}
      coverId={example.coverId}
      label={decorative ? "" : example.label}
    />
  );
  return caption ? <figure className="skin-sample">{art}<figcaption>
    {example.caption}<SkinPreviewLink id={id} name={example.skin.name} layout={layout} />
  </figcaption></figure> : art;
}

export function SkinPreviewLink({ id, name, layout }: { id: string; name: string; layout?: string | undefined }): React.JSX.Element {
  return <a className="skin-preview-link" href={skinPreviewUrl(id, location.href, layout)} target="_blank" rel="noopener"
    aria-label={"Preview " + name + " skin in a new tab"} title="Preview in a new tab"><Icon name="eye" /></a>;
}
