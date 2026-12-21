// The one tooltip of the app: any element's `title` shows in a styled tip after TOOLTIP_DELAY_MS, in place of the
// browser's slow native one. While the tip shows, the title waits in `data-tip`, so the native tip never doubles it.

/** How long a pointer or keyboard focus rests on an element before its tip shows, everywhere in the app. */
export const TOOLTIP_DELAY_MS = 200;

const GAP = 6, EDGE = 8;

/** Where a tip of `size` goes beside `anchor`: below and centred, above when there is no room below, inside the view. */
export function tipPosition(anchor: { left: number; top: number; width: number; height: number }, size: { width: number; height: number },
  view: { width: number; height: number }): { left: number; top: number } {
  const below = anchor.top + anchor.height + GAP;
  const top = below + size.height <= view.height - EDGE ? below : Math.max(EDGE, anchor.top - GAP - size.height);
  const left = Math.min(Math.max(EDGE, anchor.left + anchor.width / 2 - size.width / 2), Math.max(EDGE, view.width - EDGE - size.width));
  return { left: Math.round(left), top: Math.round(top) };
}

/** Starts the shared tooltip on a document and returns the function that stops it. */
export function installTooltips(doc: Document = document): () => void {
  const tip = doc.createElement("div");
  tip.className = "ui-tip";
  tip.setAttribute("role", "tooltip");
  tip.setAttribute("popover", "manual");
  doc.body.append(tip);
  let target: Element | null = null, timer: ReturnType<typeof setTimeout> | undefined, suppressFocusUntil = 0;
  const restore = (el: Element): void => {
    const text = el.getAttribute("data-tip");
    if (text === null) return;
    el.removeAttribute("data-tip");
    if (!el.hasAttribute("title")) el.setAttribute("title", text);
    // An element named only by its title keeps that name while the tip shows.
    if (el.hasAttribute("data-tip-label")) { el.removeAttribute("data-tip-label"); el.removeAttribute("aria-label"); }
  };
  const hide = (): void => {
    clearTimeout(timer);
    if (tip.matches(":popover-open")) tip.hidePopover();
    if (target) restore(target);
    target = null;
  };
  const show = (): void => {
    if (!target?.isConnected) { hide(); return; }
    tip.textContent = target.getAttribute("data-tip") ?? "";
    tip.showPopover();
    const box = target.getBoundingClientRect(), size = tip.getBoundingClientRect();
    const at = tipPosition(box, size, { width: doc.documentElement.clientWidth, height: doc.documentElement.clientHeight });
    tip.style.left = at.left + "px";
    tip.style.top = at.top + "px";
  };
  const enter = (from: EventTarget | null): void => {
    const el = from instanceof Element ? from.closest("[title], [data-tip]") : null;
    if (el === target) return;
    hide();
    const text = el?.getAttribute("title")?.trim();
    if (!el || !text) return;
    target = el;
    el.setAttribute("data-tip", text);
    el.removeAttribute("title");
    if (!el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby") && !el.textContent?.trim()) {
      el.setAttribute("aria-label", text);
      el.setAttribute("data-tip-label", "");
    }
    timer = setTimeout(show, TOOLTIP_DELAY_MS);
  };
  const over = (event: PointerEvent): void => { if (event.pointerType !== "touch") enter(event.target); };
  const out = (event: PointerEvent): void => {
    if (target && !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) hide();
  };
  const focus = (event: FocusEvent): void => {
    if (Date.now() >= suppressFocusUntil && event.target instanceof Element && event.target.matches(":focus-visible")) enter(event.target);
  };
  const key = (event: KeyboardEvent): void => {
    if (event.key !== "Escape") { suppressFocusUntil = 0; return; }
    hide();
    // Focus returned to a trigger while dismissing a panel with Escape should keep focus without re-opening a tooltip.
    suppressFocusUntil = Date.now() + 250;
  };
  const listeners: [string, EventListener][] = [
    ["pointerover", over as EventListener], ["pointerout", out as EventListener], ["pointerdown", hide], ["focusin", focus as EventListener],
    ["focusout", hide], ["keydown", key as EventListener], ["scroll", hide], ["wheel", hide],
  ];
  for (const [type, listener] of listeners) doc.addEventListener(type, listener, true);
  return () => {
    hide();
    for (const [type, listener] of listeners) doc.removeEventListener(type, listener, true);
    tip.remove();
  };
}
