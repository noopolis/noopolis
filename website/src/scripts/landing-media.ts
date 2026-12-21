// Media preparation helpers for the Noopolis landing slideshow: lazy poster decoding,
// real video frame readiness (requestVideoFrameCallback) and clean error fallback.
export const DEFAULT_HOLD_MS = 6600;
export const DEFAULT_DISSOLVE_MS = 1600;
const POSTER_TIMEOUT_MS = 4000;

export interface SlideNode {
  el: HTMLElement;
  id: string;
  kind: "video" | "still";
  city: string;
  location: string;
  shotLabel: string;
  alt: string;
  holdMs: number;
  dissolveMs: number;
  hasPoster: boolean;
  posterImg: HTMLImageElement | null;
  video: HTMLVideoElement | null;
  videoFrameReady: boolean;
  videoFailed: boolean;
  videoFrameHandle: number | null;
  frameWaiters: Array<(ready: boolean) => void>;
}

export function parseDurationMs(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return trimmed.endsWith("ms") ? parsed : trimmed.endsWith("s") ? parsed * 1000 : parsed;
}

export function readSlides(stage: HTMLElement, baseDissolve: number): SlideNode[] {
  return Array.from(stage.querySelectorAll<HTMLElement>("[data-slide-id]")).map((el) => {
    const existingImg = el.querySelector<HTMLImageElement>("picture img");
    return {
      el,
      id: el.dataset["slideId"] ?? "",
      kind: el.dataset["kind"] === "still" ? "still" : "video",
      city: el.dataset["city"] ?? "",
      location: el.dataset["location"] ?? "",
      shotLabel: el.dataset["shotLabel"] ?? "",
      alt: el.dataset["alt"] ?? "",
      holdMs: parseDurationMs(el.dataset["holdMs"], DEFAULT_HOLD_MS),
      dissolveMs: parseDurationMs(el.dataset["dissolveMs"], baseDissolve),
      hasPoster: Boolean(existingImg),
      posterImg: existingImg,
      video: null,
      videoFrameReady: false,
      videoFailed: false,
      videoFrameHandle: null,
      frameWaiters: [],
    };
  });
}

export function defaultDissolveMs(doc: Document): number {
  const value = getComputedStyle(doc.documentElement).getPropertyValue("--dissolve").trim();
  return parseDurationMs(value, DEFAULT_DISSOLVE_MS);
}

export function createPoster(doc: Document, id: string, alt: string): { picture: HTMLPictureElement; img: HTMLImageElement } {
  const picture = doc.createElement("picture");
  const avif = doc.createElement("source");
  avif.type = "image/avif";
  avif.srcset = `/landing/${id}.avif`;
  const img = doc.createElement("img");
  img.src = `/landing/${id}.webp`;
  img.alt = alt;
  img.width = 1920;
  img.height = 1080;
  img.decoding = "async";
  picture.append(avif, img);
  return { picture, img };
}

export function ensurePoster(doc: Document, slide: SlideNode): HTMLImageElement | null {
  if (slide.hasPoster) return slide.posterImg;
  const { picture, img } = createPoster(doc, slide.id, slide.alt);
  slide.el.prepend(picture);
  slide.hasPoster = true;
  slide.posterImg = img;
  return img;
}

export function waitForPoster(doc: Document, slide: SlideNode): Promise<void> {
  const img = ensurePoster(doc, slide);
  if (!img) return Promise.resolve();
  const decodeImg = (): Promise<void> =>
    typeof img.decode === "function" ? img.decode().catch(() => {}) : Promise.resolve();
  if (img.complete && img.naturalWidth > 0) return decodeImg();
  return new Promise((resolve) => {
    let done = false;
    const finish = (): void => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      img.removeEventListener("load", onLoad);
      img.removeEventListener("error", finish);
      resolve();
    };
    const onLoad = (): void => {
      void decodeImg().finally(finish);
    };
    const timeout = setTimeout(finish, POSTER_TIMEOUT_MS);
    img.addEventListener("load", onLoad, { once: true });
    img.addEventListener("error", finish, { once: true });
  });
}

function settleWaiters(slide: SlideNode, ready: boolean): void {
  if (!slide.frameWaiters.length) return;
  const waiters = slide.frameWaiters.splice(0);
  for (const resolve of waiters) resolve(ready);
}

export function releaseVideo(slide: SlideNode): void {
  const video = slide.video;
  if (!video) return;
  if (slide.videoFrameHandle !== null && typeof video.cancelVideoFrameCallback === "function") {
    video.cancelVideoFrameCallback(slide.videoFrameHandle);
    slide.videoFrameHandle = null;
  }
  video.pause();
  video.classList.remove("is-ready", "is-instant");
  video.removeAttribute("src");
  while (video.firstChild) video.firstChild.remove();
  video.load();
  video.remove();
  slide.video = null;
  slide.videoFrameReady = false;
  settleWaiters(slide, false);
}

export interface VideoHooks {
  isDestroyed(): boolean;
  isVisible(slide: SlideNode): boolean;
  isReducedMotion(): boolean;
  onEnded(slide: SlideNode): void;
}

export function revealVideoFrame(slide: SlideNode, video: HTMLVideoElement, hooks: VideoHooks): void {
  if (hooks.isDestroyed() || slide.video !== video || slide.videoFailed) return;
  if (video.readyState < 2 && video.videoWidth === 0) return;
  slide.videoFrameReady = true;
  if (!hooks.isVisible(slide) || hooks.isReducedMotion()) {
    video.classList.add("is-instant");
  } else {
    video.classList.remove("is-instant");
  }
  video.classList.add("is-ready");
  settleWaiters(slide, true);
}

export function armFrameReveal(slide: SlideNode, video: HTMLVideoElement, hooks: VideoHooks): void {
  if (slide.videoFrameReady) return;
  if (typeof video.requestVideoFrameCallback === "function") {
    if (slide.videoFrameHandle !== null) return;
    slide.videoFrameHandle = video.requestVideoFrameCallback(() => {
      slide.videoFrameHandle = null;
      revealVideoFrame(slide, video, hooks);
    });
    return;
  }
  const onReady = (): void => {
    if (video.readyState >= 2) revealVideoFrame(slide, video, hooks);
  };
  video.addEventListener("loadeddata", onReady, { once: true });
  video.addEventListener("playing", onReady, { once: true });
}

export function attachVideo(doc: Document, slide: SlideNode, hooks: VideoHooks): HTMLVideoElement {
  const video = doc.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.loop = false;
  video.playsInline = true;
  video.autoplay = false;
  video.preload = "auto";
  video.setAttribute("aria-hidden", "true");
  video.setAttribute("muted", "");
  video.setAttribute("playsinline", "");
  video.setAttribute("disablepictureinpicture", "");

  const av1 = doc.createElement("source");
  av1.src = `/landing/${slide.id}.webm`;
  av1.type = 'video/webm; codecs="av01.0.08M.08"';
  const mp4 = doc.createElement("source");
  mp4.src = `/landing/${slide.id}.mp4`;
  mp4.type = "video/mp4";
  video.append(av1, mp4);

  const onError = (): void => {
    if (slide.video !== video) return;
    slide.videoFailed = true;
    releaseVideo(slide);
  };
  mp4.addEventListener("error", onError, { once: true });
  video.addEventListener("error", onError, { once: true });
  video.addEventListener("ended", () => hooks.onEnded(slide));

  armFrameReveal(slide, video, hooks);
  slide.video = video;
  slide.videoFrameReady = false;
  slide.el.append(video);
  return video;
}

export function ensureVideo(
  doc: Document,
  slide: SlideNode,
  playNow: boolean,
  resetTime: boolean,
  paused: boolean,
  hooks: VideoHooks,
): HTMLVideoElement | null {
  ensurePoster(doc, slide);
  if (hooks.isReducedMotion() || slide.kind !== "video" || slide.videoFailed) return null;
  const video = slide.video ?? attachVideo(doc, slide, hooks);
  if (resetTime && !hooks.isVisible(slide) && video.currentTime > 0.15) {
    try {
      video.currentTime = 0;
      slide.videoFrameReady = false;
      video.classList.remove("is-ready", "is-instant");
      armFrameReveal(slide, video, hooks);
    } catch {
      // Ignore seek before metadata loads.
    }
  }
  if (playNow && !paused && !doc.hidden) {
    armFrameReveal(slide, video, hooks);
    void video.play().catch(() => {});
  } else if (!playNow) {
    video.pause();
  }
  return video;
}

export function waitForVideoFrame(
  doc: Document,
  slide: SlideNode,
  budgetMs: number,
  paused: boolean,
  hooks: VideoHooks,
): Promise<boolean> {
  if (hooks.isReducedMotion() || slide.kind !== "video" || slide.videoFailed) return Promise.resolve(false);
  const video = ensureVideo(doc, slide, !paused, true, paused, hooks);
  if (!video) return Promise.resolve(false);
  if (slide.videoFrameReady && video.readyState >= 2) {
    revealVideoFrame(slide, video, hooks);
    return Promise.resolve(true);
  }
  if (paused) return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    const finish = (ready: boolean): void => {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      const idx = slide.frameWaiters.indexOf(finish);
      if (idx >= 0) slide.frameWaiters.splice(idx, 1);
      resolve(ready);
    };
    const timeout = setTimeout(() => finish(false), budgetMs);
    slide.frameWaiters.push(finish);
  });
}
