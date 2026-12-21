// Lightweight slideshow controller for the Noopolis landing page.
// First paint shows the AVIF/WebP poster with zero video requests. Video clips load only for the active
// and next slides after initial paint, and never when prefers-reduced-motion is active.
import { SlideLayerStack } from "./landing-layers.ts";
import {
  type VideoHooks,
  defaultDissolveMs,
  ensurePoster,
  ensureVideo,
  hasDecodedVisual,
  isSlideUnavailable,
  prepareSlideVisual,
  readSlides,
  releaseVideo,
} from "./landing-media.ts";

export { parseDurationMs } from "./landing-media.ts";

const FIRST_VIDEO_DELAY_MS = 450;
const MANUAL_VIDEO_BUDGET_MS = 350;
const AUTO_VIDEO_BUDGET_MS = 1200;
const MIN_RESUME_HOLD_MS = 400;

export interface LandingSlideshowHandle {
  destroy(): void;
}

export function initLandingSlideshow(doc: Document = document): LandingSlideshowHandle | null {
  const stage = doc.querySelector<HTMLElement>("[data-landing-stage]");
  if (!stage) return null;

  const slides = readSlides(stage, defaultDissolveMs(doc));
  if (!slides.length) return null;

  const dots = Array.from(doc.querySelectorAll<HTMLButtonElement>("[data-slide-select]"));
  const toggleBtn = doc.querySelector<HTMLButtonElement>("[data-slide-toggle]");
  const cityEl = doc.querySelector<HTMLElement>("[data-scene-city]");
  const tagEl = doc.querySelector<HTMLElement>("[data-scene-tag]");
  const locEl = doc.querySelector<HTMLElement>("[data-scene-location]");
  const card = doc.querySelector<HTMLElement>("[data-city-card]");
  const cardKicker = card?.querySelector<HTMLElement>("[data-card-kicker]");
  const cardName = card?.querySelector<HTMLElement>("[data-card-name]");
  const cardPlace = card?.querySelector<HTMLElement>("[data-card-place]");

  const win = doc.defaultView ?? window;
  const motionQuery = win.matchMedia("(prefers-reduced-motion: reduce)");
  const layers = new SlideLayerStack();
  let reducedMotion = motionQuery.matches;
  let active = 0;
  let targetIndex = 0;
  let paused = reducedMotion;
  let videosStarted = false;
  let destroyed = false;
  let transitionToken = 0;

  let holdTimer: ReturnType<typeof setTimeout> | null = null;
  let holdStartedAt = 0;
  let holdDurationMs = slides[0]!.holdMs;
  let remainingHoldMs: number | null = null;
  let initialDelayTimer: ReturnType<typeof setTimeout> | null = null;
  let cardTimer: ReturnType<typeof setTimeout> | null = null;

  slides[0]!.el.style.zIndex = "1";

  function nextViableIndex(from: number): number | null {
    for (let step = 1; step < slides.length; step++) {
      const idx = (from + step) % slides.length;
      if (!isSlideUnavailable(slides[idx]!, reducedMotion)) return idx;
    }
    return null;
  }

  const videoHooks: VideoHooks = {
    isDestroyed: () => destroyed,
    isVisible: (slide) => layers.isVisible(slide, slides[active]!),
    isReducedMotion: () => reducedMotion,
    onFrameRevealed: (slide) => {
      if (destroyed || paused || reducedMotion || doc.hidden) return;
      if (slides[active] === slide && targetIndex === active) scheduleNext(slide.holdMs);
    },
    onEnded: (slide) => {
      if (destroyed || paused || reducedMotion || doc.hidden) return;
      if (slides[active] === slide && targetIndex === active) {
        const nextIdx = nextViableIndex(active);
        if (nextIdx !== null) void goTo(nextIdx, "auto");
      }
    },
  };

  function updateDots(selected: number): void {
    for (let i = 0; i < dots.length; i++) {
      dots[i]?.setAttribute("aria-selected", String(i === selected));
    }
  }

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

  function updateMeta(index: number, animate: boolean): void {
    const slide = slides[index];
    if (!slide) return;
    if (cityEl) cityEl.textContent = slide.city;
    if (tagEl) tagEl.textContent = slide.shotLabel;
    if (locEl) locEl.textContent = slide.location;
    updateDots(targetIndex);
    if (!card || !cardKicker || !cardName || !cardPlace) return;
    if (cardTimer !== null) {
      clearTimeout(cardTimer);
      cardTimer = null;
    }
    const applyCard = (): void => {
      cardKicker.textContent = slide.shotLabel;
      cardName.textContent = slide.city;
      cardPlace.textContent = slide.location;
      card.classList.remove("is-hiding", "is-showing");
      void card.offsetWidth;
      card.classList.add("is-showing");
    };
    if (!animate || reducedMotion) {
      applyCard();
      return;
    }
    if (Number.parseFloat(getComputedStyle(card).opacity) > 0.05) {
      card.classList.remove("is-showing");
      card.classList.add("is-hiding");
      cardTimer = setTimeout(() => {
        cardTimer = null;
        if (!destroyed) applyCard();
      }, 180);
    } else {
      applyCard();
    }
  }

  function syncMediaWindow(): void {
    const nextIndex = nextViableIndex(active);
    ensurePoster(doc, slides[active]!);
    if (videosStarted && nextIndex !== null) ensurePoster(doc, slides[nextIndex]!);
    if (reducedMotion || !videosStarted) {
      for (const slide of slides) releaseVideo(slide);
      return;
    }
    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i]!;
      if (i === active) {
        ensureVideo(doc, slide, !paused, false, paused, videoHooks);
      } else if (layers.isOverlay(slide)) {
        continue;
      } else if (i === nextIndex && !isSlideUnavailable(slide, reducedMotion)) {
        ensureVideo(doc, slide, false, true, paused, videoHooks);
      } else {
        releaseVideo(slide);
      }
    }
  }

  function clearHoldTimer(): void {
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function captureRemainingHold(): void {
    if (holdTimer === null) return;
    const elapsed = Date.now() - holdStartedAt;
    remainingHoldMs = Math.min(slides[active]!.holdMs, Math.max(MIN_RESUME_HOLD_MS, holdDurationMs - elapsed));
    clearHoldTimer();
  }

  function scheduleNext(customDelayMs?: number): void {
    clearHoldTimer();
    if (destroyed || paused || reducedMotion || doc.hidden) return;
    if (nextViableIndex(active) === null) return;
    const delay = customDelayMs ?? remainingHoldMs ?? slides[active]!.holdMs;
    remainingHoldMs = null;
    holdDurationMs = delay;
    holdStartedAt = Date.now();
    holdTimer = setTimeout(() => {
      holdTimer = null;
      const candidate = nextViableIndex(active);
      if (candidate !== null) void goTo(candidate, "auto");
    }, delay);
  }

  function commitTransition(nextIndex: number, token: number): void {
    if (destroyed || token !== transitionToken || nextIndex === active) return;
    const prev = slides[active]!;
    const next = slides[nextIndex]!;
    active = nextIndex;
    remainingHoldMs = null;
    layers.transition(prev, next, reducedMotion, () => !destroyed && token === transitionToken, syncMediaWindow);
    updateMeta(active, true);
    syncMediaWindow();
    scheduleNext();
  }

  async function goTo(nextIndex: number, trigger: "auto" | "manual" = "manual"): Promise<void> {
    if (destroyed || !slides[nextIndex]) return;
    if (nextIndex === active) {
      if (targetIndex !== active) {
        targetIndex = active;
        transitionToken += 1;
        updateDots(active);
        syncMediaWindow();
        scheduleNext();
      }
      return;
    }
    if (nextIndex === targetIndex) return;
    if (trigger === "manual" && initialDelayTimer !== null) {
      clearTimeout(initialDelayTimer);
      initialDelayTimer = null;
      if (!reducedMotion) videosStarted = true;
    }
    targetIndex = nextIndex;
    const token = ++transitionToken;
    updateDots(targetIndex);
    clearHoldTimer();

    const next = slides[nextIndex]!;
    const shouldPrepareVideo = !reducedMotion && videosStarted && next.kind === "video" && !next.videoFailed && !paused;
    const videoBudget = trigger === "auto" ? AUTO_VIDEO_BUDGET_MS : MANUAL_VIDEO_BUDGET_MS;
    const ok = await prepareSlideVisual(doc, next, shouldPrepareVideo, videoBudget, paused, videoHooks);
    if (destroyed || token !== transitionToken) return;

    if (!ok && !hasDecodedVisual(next)) {
      targetIndex = active;
      updateDots(active);
      if (trigger === "auto") {
        const fallback = nextViableIndex(nextIndex);
        if (fallback !== null && fallback !== active) {
          void goTo(fallback, "auto");
          return;
        }
      }
      scheduleNext();
      return;
    }
    commitTransition(nextIndex, token);
  }

  function startInitialVideos(): void {
    if (destroyed || reducedMotion || videosStarted || doc.hidden) return;
    videosStarted = true;
    syncMediaWindow();
    scheduleNext();
  }

  const onDotClicks = dots.map((dot, index) => {
    const handler = (): void => { void goTo(index, "manual"); };
    dot.addEventListener("click", handler);
    return { dot, handler };
  });

  const onToggleClick = (): void => {
    paused = !paused;
    updateToggleIcon();
    if (paused) {
      captureRemainingHold();
      for (const s of slides) s.video?.pause();
    } else {
      if (!reducedMotion && !videosStarted) videosStarted = true;
      const activeSlide = slides[active]!;
      if (activeSlide.video?.ended) {
        try { activeSlide.video.currentTime = 0; } catch { /* ignore seek errors */ }
      }
      syncMediaWindow();
      for (const s of layers.overlaySlides()) void s.video?.play().catch(() => {});
      scheduleNext();
    }
  };
  toggleBtn?.addEventListener("click", onToggleClick);

  const onVisibilityChange = (): void => {
    if (doc.hidden) {
      captureRemainingHold();
      for (const s of slides) s.video?.pause();
    } else if (!paused && !reducedMotion) {
      if (!videosStarted && initialDelayTimer === null && doc.readyState === "complete") {
        startInitialVideos();
      } else {
        void slides[active]?.video?.play().catch(() => {});
        for (const s of layers.overlaySlides()) void s.video?.play().catch(() => {});
        if (videosStarted) scheduleNext();
      }
    }
  };
  doc.addEventListener("visibilitychange", onVisibilityChange);

  const onMotionChange = (event: MediaQueryListEvent): void => {
    reducedMotion = event.matches;
    if (reducedMotion) {
      paused = true;
      clearHoldTimer();
      layers.settle(slides[active]!, syncMediaWindow);
    }
    updateToggleIcon();
    syncMediaWindow();
  };
  motionQuery.addEventListener("change", onMotionChange);

  updateMeta(0, false);
  updateToggleIcon();

  let onWindowLoad: (() => void) | null = null;
  if (!reducedMotion) {
    const scheduleStart = (): void => {
      initialDelayTimer = setTimeout(() => {
        initialDelayTimer = null;
        startInitialVideos();
      }, FIRST_VIDEO_DELAY_MS);
    };
    if (doc.readyState === "complete") scheduleStart();
    else {
      onWindowLoad = scheduleStart;
      win.addEventListener("load", onWindowLoad, { once: true });
    }
  }

  return {
    destroy(): void {
      destroyed = true;
      clearHoldTimer();
      layers.cancelSettle();
      if (initialDelayTimer !== null) clearTimeout(initialDelayTimer);
      if (cardTimer !== null) clearTimeout(cardTimer);
      for (const { dot, handler } of onDotClicks) dot.removeEventListener("click", handler);
      toggleBtn?.removeEventListener("click", onToggleClick);
      doc.removeEventListener("visibilitychange", onVisibilityChange);
      motionQuery.removeEventListener("change", onMotionChange);
      if (onWindowLoad) win.removeEventListener("load", onWindowLoad);
      for (const slide of slides) releaseVideo(slide);
    },
  };
}

if (typeof document !== "undefined") {
  initLandingSlideshow(document);
}
