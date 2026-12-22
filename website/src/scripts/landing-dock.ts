import type { SlideNode } from "./landing-media.ts";

/** Keep previews and pending requests separate from the last decoded scene. */
export function bindSceneDock(doc: Document, slides: SlideNode[], select: (index: number) => void) {
  const dock = doc.querySelector<HTMLElement>(".scene-dock")!;
  const tray = dock.querySelector<HTMLElement>("#scene-tray")!;
  const trigger = dock.querySelector<HTMLButtonElement>(".scene-trigger")!;
  const list = dock.querySelector<HTMLElement>("[role=listbox]")!;
  const rail = dock.querySelector<HTMLElement>("[role=tablist]")!;
  const tabs = Array.from(rail.querySelectorAll<HTMLButtonElement>("[data-slide-select]"));
  const options = Array.from(list.querySelectorAll<HTMLButtonElement>("[role=option]"));
  const city = trigger.querySelector<HTMLElement>("[data-scene-city]")!;
  const tag = trigger.querySelector<HTMLElement>("[data-scene-tag]")!;
  const location = trigger.querySelector<HTMLElement>("[data-scene-location]")!;
  const indexLabel = trigger.querySelector<HTMLElement>("[data-scene-index]")!;
  const count = tray.querySelector<HTMLElement>("[data-scene-number]")!;
  const listeners = new AbortController();
  const { signal } = listeners;
  let active = 0;
  let selected = 0;
  let preview: number | null = null;
  let pointer: number | null = null;

  function sceneNumber(index: number): string {
    return String(index + 1).padStart(2, "0");
  }

  function caption(index: number): void {
    const slide = slides[index]!;
    city.textContent = slide.city;
    tag.textContent = slide.shotLabel;
    location.textContent = slide.location;
    indexLabel.textContent = sceneNumber(index);
  }

  function hover(index: number | null): void {
    if (preview === index) return;
    if (preview !== null) tabs[preview]!.classList.remove("is-hovered");
    preview = index;
    if (preview !== null) tabs[preview]!.classList.add("is-hovered");
    caption(preview ?? active);
  }

  function update(current: number, target = current): void {
    selected = target;
    if (current !== active) {
      slides[active]!.el.setAttribute("aria-hidden", "true");
      slides[current]!.el.setAttribute("aria-hidden", "false");
      active = current;
      if (preview === null) caption(current);
    }
    count.textContent = sceneNumber(target);
    trigger.setAttribute("aria-busy", String(current !== target));
    for (const group of [tabs, options]) {
      group.forEach((button, index) => {
        button.setAttribute("aria-selected", String(index === target));
        button.tabIndex = index === target ? 0 : -1;
      });
    }
  }

  function setTray(open: boolean, keyboard = false): void {
    if (open) {
      // Closed trays are near the viewport. Native lazy loading alone still fetches every poster.
      for (const template of tray.querySelectorAll("template")) template.replaceWith(template.content);
    }
    if (!open && keyboard) trigger.focus({ preventScroll: true });
    tray.inert = !open;
    tray.setAttribute("aria-hidden", String(!open));
    dock.classList.toggle("is-tray-open", open);
    trigger.setAttribute("aria-expanded", String(open));
    if (open) {
      const current = options[selected]!;
      if (keyboard) current.focus({ preventScroll: true });
      const top = current.offsetTop - options[0]!.offsetTop;
      if (top < list.scrollTop || top + current.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top;
      }
    }
  }

  trigger.addEventListener("click", (event) => setTray(tray.inert, event.detail === 0), { signal });
  tray.querySelector(".tray-close")!.addEventListener("click", () => setTray(false, true), { signal });
  doc.addEventListener("pointerdown", (event) => {
    dock.dataset["inputMode"] = "pointer";
    if (!tray.inert && !event.composedPath().includes(dock)) setTray(false);
  }, { signal });
  doc.addEventListener("focusin", (event) => {
    if (!tray.inert && !event.composedPath().includes(dock)) setTray(false);
  }, { signal });

  for (const group of [tabs, options]) {
    group.forEach((button, index) => button.addEventListener("click", () => select(index), { signal }));
  }

  function indexAt(clientX: number): number {
    const first = tabs[0]!.getBoundingClientRect();
    const last = tabs[tabs.length - 1]!.getBoundingClientRect();
    const step = (last.left - first.left) / (tabs.length - 1);
    const nearest = Math.round((clientX - first.left - first.width / 2) / step);
    return Math.max(0, Math.min(tabs.length - 1, nearest));
  }

  rail.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || pointer !== null) return;
    hover(null);
    pointer = event.pointerId;
    rail.setPointerCapture(pointer);
    rail.classList.add("is-scrubbing");
    select(indexAt(event.clientX));
  }, { signal });
  rail.addEventListener("pointermove", (event) => {
    if (pointer === event.pointerId) {
      const index = indexAt(event.clientX);
      if (index !== selected) select(index);
    } else if (pointer === null && event.pointerType === "mouse") {
      hover(indexAt(event.clientX));
    }
  }, { signal });
  rail.addEventListener("pointerleave", () => hover(null), { signal });
  rail.addEventListener("lostpointercapture", (event) => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    rail.classList.remove("is-scrubbing");
  }, { signal });

  doc.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "Escape" && !tray.inert) {
      event.preventDefault();
      setTray(false, true);
      return;
    }
    if (target !== doc.body && !target.closest(".landing")) return;
    dock.dataset["inputMode"] = "keyboard";
    hover(null);
    if (event.key.toLowerCase() === "c") {
      event.preventDefault();
      setTray(tray.inert, true);
      return;
    }
    if (event.key === " " && !target.closest("a, button")) {
      event.preventDefault();
      dock.querySelector<HTMLButtonElement>("[data-slide-toggle]")!.click();
      return;
    }
    const inList = list.contains(target);
    const keys: Record<string, number> = {
      ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: slides.length - 1,
      ...(inList ? { ArrowDown: selected + 1, ArrowUp: selected - 1 } : {}),
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const index = (next + slides.length) % slides.length;
    select(index);
    if (inList) options[index]!.focus();
    else if (rail.contains(target)) tabs[index]!.focus();
  }, { signal });

  return { update, destroy: () => listeners.abort() };
}
