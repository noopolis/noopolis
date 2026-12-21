// Layer-stack dissolve engine for the landing slideshow.
// Maintains an opaque known-good base slide at the bottom of the stack across forward dissolves,
// in-flight reversals and rapid multi-clicks so the dark stage background never bleeds through.
import type { SlideNode } from "./landing-media.ts";

const MIN_REVERSE_DISSOLVE_MS = 120;

export class SlideLayerStack {
  private topZ = 1;
  private readonly underStack: SlideNode[] = [];
  private readonly fadingOutStack: SlideNode[] = [];
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private settleCleanup: (() => void) | null = null;

  isVisible(slide: SlideNode, activeSlide: SlideNode): boolean {
    return slide === activeSlide || this.underStack.includes(slide) || this.fadingOutStack.includes(slide);
  }

  isOverlay(slide: SlideNode): boolean {
    return this.underStack.includes(slide) || this.fadingOutStack.includes(slide);
  }

  overlaySlides(): SlideNode[] {
    return [...this.underStack, ...this.fadingOutStack];
  }

  cancelSettle(): void {
    if (this.settleTimer !== null) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    if (this.settleCleanup) {
      this.settleCleanup();
      this.settleCleanup = null;
    }
  }

  private clearLayer(slide: SlideNode): void {
    slide.el.classList.remove("is-under", "is-entering", "is-instant", "is-fading-out-prep", "is-fading-out");
    slide.el.style.zIndex = "";
    slide.el.style.opacity = "";
  }

  settle(topSlide: SlideNode, onSettled: () => void): void {
    this.cancelSettle();
    for (const s of [...this.underStack, ...this.fadingOutStack]) {
      if (s !== topSlide) this.clearLayer(s);
    }
    this.underStack.length = 0;
    this.fadingOutStack.length = 0;
    this.clearLayer(topSlide);
    topSlide.el.classList.add("is-active");
    topSlide.el.style.zIndex = "1";
    this.topZ = 1;
    onSettled();
  }

  private armSettle(
    watchEl: HTMLElement,
    topSlide: SlideNode,
    duration: number,
    isCurrent: () => boolean,
    onSettled: () => void,
  ): void {
    if (duration === 0) {
      this.settle(topSlide, onSettled);
      return;
    }
    const onEnd = (event: TransitionEvent): void => {
      if (event.target === watchEl && event.propertyName === "opacity" && isCurrent()) {
        this.settle(topSlide, onSettled);
      }
    };
    watchEl.addEventListener("transitionend", onEnd);
    this.settleCleanup = () => watchEl.removeEventListener("transitionend", onEnd);
    this.settleTimer = setTimeout(() => {
      if (isCurrent()) this.settle(topSlide, onSettled);
    }, duration + 80);
  }

  private reverseToBase(
    prev: SlideNode,
    next: SlideNode,
    reducedMotion: boolean,
    isCurrent: () => boolean,
    onSettled: () => void,
  ): void {
    const overlays = [...this.underStack.slice(1), ...this.fadingOutStack, prev].filter((s) => s !== next);
    this.underStack.length = 0;
    this.fadingOutStack.length = 0;

    let maxOpacity = 0;
    for (const ov of overlays) {
      const op = Number.parseFloat(getComputedStyle(ov.el).opacity);
      if (!Number.isFinite(op) || op <= 0.01) {
        ov.el.classList.remove("is-active");
        this.clearLayer(ov);
        continue;
      }
      maxOpacity = Math.max(maxOpacity, op);
      ov.el.classList.remove("is-active", "is-under", "is-entering", "is-instant", "is-fading-out");
      ov.el.classList.add("is-fading-out-prep");
      ov.el.style.opacity = String(op);
      this.fadingOutStack.push(ov);
    }

    next.el.classList.remove("is-under", "is-entering", "is-fading-out-prep", "is-fading-out");
    next.el.classList.add("is-instant", "is-active");
    next.el.style.opacity = "";
    next.el.style.zIndex = "1";

    const duration = reducedMotion || !this.fadingOutStack.length
      ? 0
      : Math.max(MIN_REVERSE_DISSOLVE_MS, Math.round(maxOpacity * prev.dissolveMs));

    if (this.fadingOutStack.length && duration > 0) {
      void next.el.offsetWidth;
      for (const ov of this.fadingOutStack) {
        ov.el.style.setProperty("--slide-dissolve", `${duration}ms`);
        ov.el.classList.remove("is-fading-out-prep");
        ov.el.classList.add("is-fading-out");
        ov.el.style.opacity = "";
      }
    }

    const watchEl = this.fadingOutStack[this.fadingOutStack.length - 1]?.el ?? next.el;
    this.armSettle(watchEl, next, duration, isCurrent, onSettled);
  }

  transition(
    prev: SlideNode,
    next: SlideNode,
    reducedMotion: boolean,
    isCurrent: () => boolean,
    onSettled: () => void,
  ): void {
    this.cancelSettle();
    if (this.underStack[0] === next) {
      this.reverseToBase(prev, next, reducedMotion, isCurrent, onSettled);
      return;
    }

    const duration = reducedMotion ? 0 : prev.dissolveMs;
    const nextFadingIdx = this.fadingOutStack.indexOf(next);
    const resumeOpacity = nextFadingIdx >= 0 ? Number.parseFloat(getComputedStyle(next.el).opacity) : 0;
    if (nextFadingIdx >= 0) this.fadingOutStack.splice(nextFadingIdx, 1);

    const prevOpacity = Number.parseFloat(getComputedStyle(prev.el).opacity);
    prev.el.classList.remove("is-active", "is-entering", "is-instant", "is-fading-out-prep", "is-fading-out");
    if (this.underStack.length > 0 && Number.isFinite(prevOpacity) && prevOpacity <= 0.01) {
      this.clearLayer(prev);
    } else {
      if (!this.underStack.includes(prev)) this.underStack.push(prev);
      prev.el.classList.add("is-under");
      if (!prev.el.style.zIndex) prev.el.style.zIndex = String(this.topZ);
      prev.el.style.opacity = this.underStack[0] !== prev && Number.isFinite(prevOpacity) && prevOpacity < 0.999
        ? String(prevOpacity) : "";
    }

    for (const ov of this.fadingOutStack.splice(0)) {
      const op = Number.parseFloat(getComputedStyle(ov.el).opacity);
      if (!Number.isFinite(op) || op <= 0.01) {
        this.clearLayer(ov);
        continue;
      }
      ov.el.classList.remove("is-fading-out-prep", "is-fading-out");
      ov.el.classList.add("is-under");
      ov.el.style.opacity = String(op);
      if (!this.underStack.includes(ov)) this.underStack.push(ov);
    }

    const nextUnderIdx = this.underStack.indexOf(next);
    if (nextUnderIdx >= 0) this.underStack.splice(nextUnderIdx, 1);

    this.topZ += 1;
    next.el.style.setProperty("--slide-dissolve", `${duration}ms`);
    next.el.style.zIndex = String(this.topZ);

    if (duration === 0) {
      next.el.classList.remove("is-under", "is-entering", "is-fading-out-prep", "is-fading-out");
      next.el.style.opacity = "";
      next.el.classList.add("is-instant", "is-active");
    } else {
      next.el.classList.remove("is-under", "is-active", "is-instant", "is-fading-out-prep", "is-fading-out");
      next.el.classList.add("is-entering");
      next.el.style.opacity = resumeOpacity > 0.01 && resumeOpacity < 0.999 ? String(resumeOpacity) : "";
      void next.el.offsetWidth;
      next.el.classList.remove("is-entering");
      next.el.style.opacity = "";
      next.el.classList.add("is-active");
    }

    this.armSettle(next.el, next, duration, isCurrent, onSettled);
  }
}
