const coverSelector = "img[data-picker-cover]";
const startSelector = "[data-picker-launch], [data-start-scene]";

// Chromium's native lazy image margin spans many more than one picker row.
export function watchPickerCovers(frame: HTMLElement): () => void {
  let scroller: HTMLElement | null = null;
  let observer: IntersectionObserver | undefined;
  let paused = false;
  const waiting = new Set<HTMLImageElement>();

  const refresh = (): void => {
    const next = frame.matches(".ns-root") ? frame : frame.querySelector<HTMLElement>(".ns-root");
    if (scroller !== next) {
      observer?.disconnect();
      waiting.clear();
      scroller = next;
      paused = !!document.getElementById("opening-editor");
      observer = next ? new IntersectionObserver((entries) => {
        if (paused) return;
        for (const { target, isIntersecting } of entries) {
          if (!(target instanceof HTMLImageElement) || !isIntersecting || !waiting.delete(target)) continue;
          observer?.unobserve(target);
          const source = target.dataset["pickerCover"];
          if (source && target.isConnected && !target.closest('[aria-hidden="true"]')) target.src = source;
        }
      }, { root: next, rootMargin: "0px 0px 72px" }) : undefined;
    }
    if (!scroller || paused || !observer) return;
    for (const image of waiting) {
      if (scroller.contains(image)) continue;
      observer.unobserve(image);
      waiting.delete(image);
    }
    for (const image of scroller.querySelectorAll<HTMLImageElement>(coverSelector)) {
      if (waiting.has(image) || image.hasAttribute("src") || image.closest('[aria-hidden="true"]')) continue;
      waiting.add(image);
      observer.observe(image);
    }
  };

  const stop = (event: Event): void => {
    if (!(event.target instanceof Element) || !scroller) return;
    const start = event.target.closest<HTMLButtonElement>(startSelector);
    if (!start || start.disabled) return;
    paused = true;
    observer?.disconnect();
    waiting.clear();
    const selected = start.closest(".ns-row");
    for (const image of scroller.querySelectorAll<HTMLImageElement>(`${coverSelector}[src]`))
      if (!image.complete && !selected?.contains(image)) image.removeAttribute("src");
  };
  const resume = (): void => { paused = false; refresh(); };
  const changes = new MutationObserver(refresh);
  changes.observe(frame, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden"] });
  frame.addEventListener("click", stop, true);
  frame.addEventListener("noopolis:picker-covers-resume", resume);
  refresh();
  return () => {
    changes.disconnect();
    observer?.disconnect();
    frame.removeEventListener("click", stop, true);
    frame.removeEventListener("noopolis:picker-covers-resume", resume);
  };
}
