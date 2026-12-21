// Tells the styles how tall the open clock panel and playback bar are, so the phone Place sheet can sit above them
// instead of under them (--v33-clock-lift: the distance from the top of the open dock to the bottom of the window).
import * as React from "react";

const DOCK = ".live-dock[data-open]";

/** Keeps `--v33-clock-lift` on the document root while a clock panel is open; removes it when none is. */
export function useClockLift(): void {
  React.useEffect(() => {
    const root = document.documentElement;
    let watching: ResizeObserver | null = null;
    let dock: Element | null = null;
    const apply = (): void => {
      const next = document.querySelector(DOCK);
      if (next !== dock) {
        watching?.disconnect();
        dock = next;
        if (dock && typeof ResizeObserver !== "undefined") {
          watching = new ResizeObserver(apply);
          watching.observe(dock);
          for (const child of dock.children) watching.observe(child);
        }
      }
      // The dock can be taller than what it shows (its box runs up the pane), so measure the panel and bar themselves.
      const top = dock ? Math.min(...[...dock.children].map((child) => child.getBoundingClientRect()).filter((box) => box.height > 0).map((box) => box.top), window.innerHeight) : null;
      if (top !== null) root.style.setProperty("--v33-clock-lift", Math.max(0, Math.round(window.innerHeight - top)) + "px");
      else root.style.removeProperty("--v33-clock-lift");
    };
    const mutations = new MutationObserver(apply);
    mutations.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-open"] });
    window.addEventListener("resize", apply);
    apply();
    return () => {
      mutations.disconnect();
      watching?.disconnect();
      window.removeEventListener("resize", apply);
      root.style.removeProperty("--v33-clock-lift");
    };
  }, []);
}
