// Lightweight slideshow controller for the Noopolis landing page.
// First paint shows the AVIF/WebP poster with zero video requests. Video clips load only for the active
// and next slides after initial paint, and never when prefers-reduced-motion is active.
const SLIDE_INTERVAL_MS = 6600;
const FIRST_VIDEO_DELAY_MS = 450;

// How long one city dissolves into the next: the stylesheet's --dissolve, in milliseconds.
function dissolveMs(): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--dissolve").trim();
  const seconds = Number.parseFloat(value);
  return Number.isFinite(seconds) ? seconds * (value.endsWith("ms") ? 1 : 1000) : 1600;
}

interface SlideNode {
  el: HTMLElement;
  id: string;
  kind: "video" | "still";
  city: string;
  location: string;
  shotLabel: string;
  alt: string;
  holdMs: number;
  hasPoster: boolean;
  video: HTMLVideoElement | null;
}

function createPoster(id: string, alt: string): HTMLPictureElement {
  const picture = document.createElement("picture");
  const avif = document.createElement("source");
  avif.type = "image/avif";
  avif.srcset = `/landing/${id}.avif`;
  const img = document.createElement("img");
  img.src = `/landing/${id}.webp`;
  img.alt = alt;
  img.width = 1920;
  img.height = 1080;
  img.decoding = "async";
  picture.append(avif, img);
  return picture;
}

function createVideo(id: string): HTMLVideoElement {
  const video = document.createElement("video");
  video.muted = true;
  video.defaultMuted = true;
  video.loop = false;
  video.playsInline = true;
  video.autoplay = true;
  video.preload = "auto";
  video.setAttribute("aria-hidden", "true");
  video.setAttribute("muted", "");
  video.setAttribute("playsinline", "");
  video.setAttribute("disablepictureinpicture", "");

  const av1 = document.createElement("source");
  av1.src = `/landing/${id}.webm`;
  av1.type = 'video/webm; codecs="av01.0.08M.08"';
  const mp4 = document.createElement("source");
  mp4.src = `/landing/${id}.mp4`;
  mp4.type = "video/mp4";
  video.append(av1, mp4);

  const reveal = (): void => {
    video.classList.add("is-ready");
  };
  video.addEventListener("playing", reveal, { once: true });
  video.addEventListener("canplay", () => {
    if (video.closest(".slide")?.classList.contains("is-active")) {
      void video.play().catch(() => {});
    }
  });
  return video;
}

export function initLandingSlideshow(): void {
  const stage = document.querySelector<HTMLElement>("[data-landing-stage]");
  if (!stage) return;

  const slides: SlideNode[] = Array.from(stage.querySelectorAll<HTMLElement>("[data-slide-id]")).map((el) => ({
    el,
    id: el.dataset["slideId"] ?? "",
    kind: el.dataset["kind"] === "still" ? "still" : "video",
    city: el.dataset["city"] ?? "",
    location: el.dataset["location"] ?? "",
    shotLabel: el.dataset["shotLabel"] ?? "",
    alt: el.dataset["alt"] ?? "",
    holdMs: Number(el.dataset["holdMs"]) || SLIDE_INTERVAL_MS,
    hasPoster: Boolean(el.querySelector("picture")),
    video: null,
  }));
  if (!slides.length) return;

  const dots = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-slide-select]"));
  const toggleBtn = document.querySelector<HTMLButtonElement>("[data-slide-toggle]");
  const cityEl = document.querySelector<HTMLElement>("[data-scene-city]");
  const tagEl = document.querySelector<HTMLElement>("[data-scene-tag]");
  const locEl = document.querySelector<HTMLElement>("[data-scene-location]");
  const card = document.querySelector<HTMLElement>("[data-city-card]");
  const cardKicker = card?.querySelector<HTMLElement>("[data-card-kicker]");
  const cardName = card?.querySelector<HTMLElement>("[data-card-name]");
  const cardPlace = card?.querySelector<HTMLElement>("[data-card-place]");

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  let active = 0;
  let paused = reducedMotion;
  let videosStarted = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // The slide fading out keeps playing its clip until the dissolve ends, instead of falling back to its poster.
  let leaving: SlideNode | null = null;
  let leavingTimer: ReturnType<typeof setTimeout> | null = null;

  function updateToggleIcon(): void {
    if (!toggleBtn) return;
    toggleBtn.setAttribute("aria-pressed", String(paused));
    toggleBtn.setAttribute("aria-label", paused ? "Play slideshow" : "Pause slideshow");
    toggleBtn.title = paused ? "Play slideshow" : "Pause slideshow";
    const pauseIcon = toggleBtn.querySelector<SVGElement>("[data-icon-pause]");
    const playIcon = toggleBtn.querySelector<SVGElement>("[data-icon-play]");
    if (pauseIcon) pauseIcon.style.display = paused ? "none" : "block";
    if (playIcon) playIcon.style.display = paused ? "block" : "none";
  }

  function updateMeta(index: number): void {
    const slide = slides[index];
    if (!slide) return;
    if (cityEl) cityEl.textContent = slide.city;
    if (tagEl) tagEl.textContent = slide.shotLabel;
    if (locEl) locEl.textContent = slide.location;
    for (let i = 0; i < dots.length; i++) {
      dots[i]?.setAttribute("aria-selected", String(i === index));
    }
    if (card && cardKicker && cardName && cardPlace) {
      cardKicker.textContent = slide.shotLabel;
      cardName.textContent = slide.city;
      cardPlace.textContent = slide.location;
      // Restart the title's rise for the city now dissolving in.
      card.classList.remove("is-showing");
      void card.offsetWidth;
      card.classList.add("is-showing");
    }
  }

  function releaseVideo(slide: SlideNode): void {
    if (!slide.video) return;
    slide.video.pause();
    slide.video.removeAttribute("src");
    while (slide.video.firstChild) slide.video.firstChild.remove();
    slide.video.load();
    slide.video.remove();
    slide.video = null;
  }

  function ensurePoster(slide: SlideNode): void {
    if (slide.hasPoster) return;
    slide.el.prepend(createPoster(slide.id, slide.alt));
    slide.hasPoster = true;
  }

  function ensureVideo(slide: SlideNode, playNow: boolean, resetTime = false): void {
    ensurePoster(slide);
    if (reducedMotion || slide.kind !== "video") return;
    if (!slide.video) {
      slide.video = createVideo(slide.id);
      slide.el.append(slide.video);
    }
    if (resetTime && slide.video.currentTime > 0.15) {
      try { slide.video.currentTime = 0; } catch { /* ignore seek before metadata */ }
    }
    if (playNow && !paused) {
      void slide.video.play().catch(() => {});
    } else if (!playNow) {
      slide.video.pause();
    }
  }

  function syncMediaWindow(resetActive = false): void {
    const nextIndex = (active + 1) % slides.length;
    ensurePoster(slides[active]!);
    if (videosStarted) ensurePoster(slides[nextIndex]!);
    if (reducedMotion || !videosStarted) {
      for (const slide of slides) releaseVideo(slide);
      return;
    }
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i]!;
      if (i === active) {
        ensureVideo(slide, !paused, resetActive);
      } else if (i === nextIndex) {
        ensureVideo(slide, false, true);
      } else if (slide === leaving) {
        continue;
      } else {
        releaseVideo(slide);
      }
    }
  }

  function clearSchedule(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleNext(): void {
    clearSchedule();
    if (paused || reducedMotion || document.hidden) return;
    timer = setTimeout(() => {
      goTo((active + 1) % slides.length);
    }, slides[active]!.holdMs);
  }

  function goTo(nextIndex: number): void {
    if (nextIndex === active || !slides[nextIndex]) return;
    const prev = slides[active]!;
    const next = slides[nextIndex]!;
    prev.el.classList.remove("is-active");
    prev.el.classList.add("is-leaving");
    next.el.classList.remove("is-leaving");
    next.el.classList.add("is-active");
    if (leavingTimer !== null) clearTimeout(leavingTimer);
    if (leaving && leaving !== next) leaving.el.classList.remove("is-leaving");
    leaving = prev;
    leavingTimer = window.setTimeout(() => {
      prev.el.classList.remove("is-leaving");
      leaving = null;
      leavingTimer = null;
      syncMediaWindow(false);
    }, dissolveMs() + 50);
    active = nextIndex;
    updateMeta(active);
    syncMediaWindow(true);
    scheduleNext();
  }

  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => goTo(index));
  });

  toggleBtn?.addEventListener("click", () => {
    paused = !paused;
    updateToggleIcon();
    if (paused) {
      clearSchedule();
      slides[active]?.video?.pause();
    } else {
      if (!reducedMotion && !videosStarted) {
        videosStarted = true;
      }
      syncMediaWindow(false);
      scheduleNext();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      clearSchedule();
      slides[active]?.video?.pause();
    } else if (!paused && !reducedMotion) {
      void slides[active]?.video?.play().catch(() => {});
      scheduleNext();
    }
  });

  motionQuery.addEventListener("change", (event) => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      paused = true;
      clearSchedule();
    }
    updateToggleIcon();
    syncMediaWindow(false);
  });

  updateMeta(0);
  updateToggleIcon();

  if (!reducedMotion) {
    const startVideos = (): void => {
      window.setTimeout(() => {
        videosStarted = true;
        syncMediaWindow(false);
        scheduleNext();
      }, FIRST_VIDEO_DELAY_MS);
    };
    if (document.readyState === "complete") startVideos();
    else window.addEventListener("load", startVideos, { once: true });
  }
}

initLandingSlideshow();
