// Lightweight slideshow controller for the Noopolis landing page.
// First paint shows the AVIF/WebP poster with zero video requests. Video clips load only for the active
// and next slides after initial paint, and never when prefers-reduced-motion is active.
import { bindSceneDock } from "./landing-dock.ts";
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

  const dock = bindSceneDock(doc, slides, (index) => { void goTo(index); });
  const toggleBtn = doc.querySelector<HTMLButtonElement>("[data-slide-toggle]");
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

  function updateToggleIcon(): void {
    if (!toggleBtn) return;
    toggleBtn.setAttribute("aria-pressed", String(paused));
    toggleBtn.disabled = reducedMotion;
    toggleBtn.title = reducedMotion ? "Playback disabled by reduced motion" : paused ? "Play film" : "Pause film";
    toggleBtn.setAttribute("aria-label", toggleBtn.title);
    const pauseIcon = toggleBtn.querySelector<SVGElement>("[data-icon-pause]");
    const playIcon = toggleBtn.querySelector<SVGElement>("[data-icon-play]");
    if (pauseIcon) pauseIcon.style.display = paused ? "none" : "block";
    if (playIcon) playIcon.style.display = paused ? "block" : "none";
  }

  // During a dissolve reserve the decoders for the two visible clips. Rapid scrubs
  // can stack more layers. Keep those frames intact and use the incoming poster until settle.
  function syncMediaWindow(): void {
    ensurePoster(doc, slides[active]!);
    if (reducedMotion || !videosStarted) {
      for (const slide of slides) releaseVideo(slide);
      return;
    }
    const overlays = layers.overlaySlides();
    const preload = !overlays.length && targetIndex === active ? nextViableIndex(active) : null;
    for (let i = 0; i < slides.length; i++) {
      if (i !== active && i !== targetIndex && i !== preload && !layers.isOverlay(slides[i]!)) releaseVideo(slides[i]!);
    }
    if (overlays.filter((slide) => slide.video).length < 2) {
      ensureVideo(doc, slides[active]!, !paused, false, paused, videoHooks);
    }
    if (preload !== null) ensureVideo(doc, slides[preload]!, false, true, paused, videoHooks);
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
    // A pending selection may fail or be cancelled. Let the displayed transition settle until a new one commits.
    layers.transition(prev, next, reducedMotion, () => !destroyed && active === nextIndex, syncMediaWindow);
    dock.update(active);
    syncMediaWindow();
    scheduleNext();
  }

  async function goTo(nextIndex: number, trigger: "auto" | "manual" = "manual"): Promise<void> {
    if (destroyed || !slides[nextIndex]) return;
    if (nextIndex === active) {
      if (targetIndex !== active) {
        targetIndex = active;
        transitionToken += 1;
        dock.update(active);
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
    dock.update(active, targetIndex);
    clearHoldTimer();

    const next = slides[nextIndex]!;
    // Drop stale preloads and unfinished scrubs before preparing a different scene.
    for (const slide of slides) {
      if (slide !== next && !layers.isVisible(slide, slides[active]!)) releaseVideo(slide);
    }
    const canDecode = next.video !== null || slides.filter((slide) => slide.video).length < 2;
    const shouldPrepareVideo = canDecode && !reducedMotion && videosStarted && !paused;
    const videoBudget = trigger === "auto" ? AUTO_VIDEO_BUDGET_MS : MANUAL_VIDEO_BUDGET_MS;
    const ok = await prepareSlideVisual(doc, next, shouldPrepareVideo, videoBudget, paused, videoHooks);
    if (destroyed || token !== transitionToken) return;

    if (!ok && !hasDecodedVisual(next)) {
      targetIndex = active;
      dock.update(active);
      syncMediaWindow();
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

  dock.update(0);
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
      dock.destroy();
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
