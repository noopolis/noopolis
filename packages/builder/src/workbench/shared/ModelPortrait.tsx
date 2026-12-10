// A world model (robot, vehicle, group landmark) drawn as a still once it scrolls into view.
import * as React from "react";
import type { ModelArt } from "../../worlds/manifest.ts";
import { withWorlds } from "./worlds.ts";

export function ModelPortrait({ art, fallback, size }: { art: ModelArt; fallback?: React.ReactNode; size?: number }): React.JSX.Element {
  const host = React.useRef<HTMLSpanElement>(null);
  const key = JSON.stringify(art);
  const [url, setUrl] = React.useState<string | null>(null);
  React.useEffect(() => {
    const target = host.current;
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      withWorlds((worlds) => setUrl(worlds.modelPortrait(art, size)));
    }, { rootMargin: "120px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [key]);
  return <span ref={host} className="model-portrait" data-model={art.kind}>
    {url ? <img src={url} alt="" draggable={false} /> : url === "" ? fallback : null}
  </span>;
}
