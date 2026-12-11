// The home page's backdrop: a muted loop recorded from our own scenes (Amsterdam's canals, the Berlin TV tower café,
// the Almagro flat) under a dark scrim. The video loads only once the page has shown; with reduced motion it stays
// its still poster, the loop's first frame.
import * as React from "react";
import { homeMediaUrl } from "../shared/index.ts";

const LOOP = "scenes-loop.mp4";
const POSTER = "scenes-loop.avif";

const stillOnly = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// Runs once the page has loaded and the browser is idle, so the video never competes with the first paint.
function afterLoad(run: () => void): () => void {
  let idle = 0;
  const later = (): void => {
    idle = typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 1500 }) : window.setTimeout(run, 200);
  };
  if (document.readyState === "complete") later();
  else addEventListener("load", later, { once: true });
  return () => {
    removeEventListener("load", later);
    if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
    clearTimeout(idle);
  };
}

export function HomeVideo(): React.JSX.Element {
  const video = React.useRef<HTMLVideoElement>(null);
  const [src, setSrc] = React.useState<string>();
  React.useEffect(() => stillOnly() ? undefined : afterLoad(() => { setSrc(homeMediaUrl(LOOP)); }), []);
  React.useEffect(() => {
    const element = video.current;
    if (!src || !element) return;
    element.muted = true;
    element.play().catch(() => { /* autoplay refused: the poster stays */ });
  }, [src]);
  return (
    <div className="home-video" aria-hidden="true">
      <video ref={video} src={src} poster={homeMediaUrl(POSTER)} muted loop playsInline autoPlay preload="none"
        disablePictureInPicture tabIndex={-1} />
    </div>
  );
}
