// A link to another world drawn over the street map (Design-Board v33 buildbridgedone): a pin on this city's map
// origin with the link's card above it and the city's below, a dashed line from it toward the linked world at its real
// bearing, the linked world's card where that line leaves the clear part of the view, and the link's chips along the
// bottom. Everything is placed in the part of the view no control covers, each time the view draws.
import type { WorldLinkMarks } from "../../../core/index.ts";
import type { Point, SceneCamera } from "../../../shared/layout/index.ts";
import { iconNode } from "../../../shared/view/index.ts";
import { viewClear, type ViewBox } from "./street-view-clear.ts";
import type { StreetUi } from "./street-view-types.ts";

const SVG = "http://www.w3.org/2000/svg";
// Room kept between the marks and the clear part's edges, and between the pin and its cards, in pixels.
const INSET = 10, GAP = 16;
// How close the camera comes when it turns to a covered pin: the phone board's view of the Dam.
const AIM_ZOOM = 3;
// A pin stands on the ground at the map's origin, a little above it as the place anchors do.
const LIFT = 0.4, ORIGIN: Point = [0, LIFT, 0];

export interface StreetLinkMarks {
  set(marks: WorldLinkMarks | null): void;
  paint(view: SceneCamera): void;
}

interface Card { el: HTMLDivElement; title: HTMLElement; detail: HTMLElement }
function card(kind: string, icon?: string): Card {
  const el = document.createElement("div"), text = document.createElement("span");
  const title = document.createElement("b"), detail = document.createElement("small");
  el.className = "street-link-card " + kind;
  text.append(title, detail);
  if (icon) el.append(iconNode(icon));
  el.append(text);
  return { el, title, detail };
}

interface Size { w: number; h: number }
const meets = (a: ViewBox, b: ViewBox): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(Math.max(lo, hi), v));
const place = (el: HTMLElement, x: number, y: number): void => {
  const value = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  if (el.style.transform !== value) el.style.transform = value;
};

const same = (a: ViewBox | null, b: ViewBox): boolean => !!a && a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

/** The link's marks, in their own layer of `space`, removed with `signal`; `redraw` draws the view again when the
 *  controls over it move (a sheet opens or closes). Once for each link shown, when the controls cover its pin (a phone's
 *  sheet), the camera turns to the pin and comes close enough to show it in the clear part, as the phone board does. */
export function streetLinkMarks(space: HTMLElement, signal: AbortSignal, ui: StreetUi, redraw: () => void): StreetLinkMarks {
  const layer = document.createElement("div");
  layer.className = "street-link-marks";
  layer.setAttribute("role", "group");
  layer.setAttribute("aria-label", "Linked world on the map");
  layer.hidden = true;
  const svg = document.createElementNS(SVG, "svg"), line = document.createElementNS(SVG, "line"), head = document.createElementNS(SVG, "path");
  svg.setAttribute("class", "street-link-line");
  svg.setAttribute("aria-hidden", "true");
  svg.append(line, head);
  const pin = document.createElement("span");
  pin.className = "street-link-pin";
  pin.setAttribute("aria-hidden", "true");
  const link = card("street-link-link", "relation"), here = card("street-link-here"), away = card("street-link-away", "arrow");
  const chips = document.createElement("div");
  chips.className = "street-link-chips";
  layer.append(svg, pin, link.el, here.el, away.el, chips);
  space.append(layer);
  let marks: WorldLinkMarks | null = null, clear: ViewBox | null = null, watch = 0, panned = false;
  // The covering controls open and close without the view drawing: while marks show, look four times a second.
  const look = (): void => {
    const next = viewClear(space);
    if (!same(clear, next)) { clear = next; redraw(); }
  };
  signal.addEventListener("abort", () => { clearInterval(watch); layer.remove(); }, { once: true });

  function set(next: WorldLinkMarks | null): void {
    marks = next;
    clearInterval(watch);
    clear = null;
    panned = false;
    if (!next) { layer.hidden = true; return; }
    watch = window.setInterval(look, 250);
    for (const [c, text] of [[link, next.link], [here, next.here], [away, next.away]] as const) {
      c.title.textContent = text.title;
      c.detail.textContent = text.detail;
    }
    chips.replaceChildren(...next.chips.map((text) => Object.assign(document.createElement("span"), { textContent: text })));
  }

  function paint(view: SceneCamera): void {
    if (!marks) return;
    clear ??= viewClear(space);
    const box = { left: clear.left + INSET, top: clear.top + INSET, right: clear.right - INSET, bottom: clear.bottom - INSET };
    const p = view.project(ORIGIN);
    const shown = !view.perspective && p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom;
    if (layer.hidden === shown) layer.hidden = !shown;
    if (!shown && !panned && !view.perspective && box.right > box.left && box.bottom > box.top) {
      panned = true;
      // The pin centred across the clear part and two thirds down it, under the link's card.
      const pan = { x: (box.left + box.right) / 2 - view.w / 2, y: box.top + (box.bottom - box.top) * 2 / 3 - view.h / 2 };
      queueMicrotask(() => { Object.assign(ui, { cityAnchor: [...ORIGIN], zoom: Math.max(ui.zoom, AIM_ZOOM), orbitPan: pan }); redraw(); });
      return;
    }
    if (!shown) return;
    place(pin, p.x, p.y);
    // Each mark takes the first of its spots that lies in the clear part and over no mark placed before it, or hides.
    const parts = [link.el, here.el, away.el, chips];
    for (const el of parts) if (el.hidden) el.hidden = false;
    const [l, h, a, c] = parts.map((el) => ({ w: el.offsetWidth, h: el.offsetHeight })) as [Size, Size, Size, Size];
    const taken: ViewBox[] = [{ left: p.x - 12, top: p.y - 12, right: p.x + 12, bottom: p.y + 12 }];
    const put = (el: HTMLElement, size: Size, spots: readonly (readonly [number, number])[]): ViewBox | null => {
      for (const [x, y] of spots) {
        const r = { left: x, top: y, right: x + size.w, bottom: y + size.h };
        if (r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom || taken.some((o) => meets(r, o))) continue;
        taken.push(r);
        place(el, x, y);
        return r;
      }
      el.hidden = true;
      return null;
    };
    const across = (size: Size): number => clamp(p.x - size.w / 2, box.left, box.right - size.w);
    const above = (size: Size): readonly [number, number] => [across(size), p.y - GAP - size.h];
    const below = (size: Size): readonly [number, number] => [across(size), p.y + GAP];
    put(link.el, l, [above(l), below(l)]);
    // The linked world's real bearing, turned into the screen's direction from the pin, to where it leaves the clear part.
    const b = marks.away.bearing * Math.PI / 180, far = view.project([Math.sin(b) * 100, LIFT, -Math.cos(b) * 100]);
    const dx = far.x - p.x, dy = far.y - p.y, length = Math.hypot(dx, dy) || 1, ux = dx / length, uy = dy / length;
    const reach = (u: number, from: number, lo: number, hi: number): number => u > 1e-6 ? (hi - from) / u : u < -1e-6 ? (lo - from) / u : Infinity;
    const t = Math.min(reach(ux, p.x, box.left, box.right), reach(uy, p.y, box.top, box.bottom));
    const along = [1, .85, .7, .55, .4].flatMap((f) => [0, -1, 1].map((side): readonly [number, number] => {
      const x = p.x + ux * t * f - uy * side * (a.h + GAP), y = p.y + uy * t * f + ux * side * (a.h + GAP);
      return [clamp(x - a.w / 2, box.left, box.right - a.w), clamp(y - a.h / 2, box.top, box.bottom - a.h)];
    }));
    // Where the bearing has no room (a sheet over that side), the free spot nearest the line's end.
    const ex = p.x + ux * t, ey = p.y + uy * t, grid: (readonly [number, number])[] = [];
    for (let y = box.top; y + a.h <= box.bottom; y += 12) for (let x = box.left; x + a.w <= box.right; x += 12) grid.push([x, y]);
    grid.sort(([x1, y1], [x2, y2]) => Math.hypot(x1 + a.w / 2 - ex, y1 + a.h / 2 - ey) - Math.hypot(x2 + a.w / 2 - ex, y2 + a.h / 2 - ey));
    const card = put(away.el, a, [...along, ...grid]);
    put(here.el, h, [below(h), above(h)]);
    put(chips, c, [[box.left, box.bottom - c.h], [box.left, box.top]]);
    line.toggleAttribute("hidden", !card);
    head.toggleAttribute("hidden", !card);
    if (!card) return;
    // The line keeps the real bearing and stops level with the linked world's card, its head pointing on.
    const middle = ((card.left + card.right) / 2 - p.x) * ux + ((card.top + card.bottom) / 2 - p.y) * uy;
    const into = Math.max(24, middle - (Math.abs(ux) * a.w + Math.abs(uy) * a.h) / 2);
    const sx = p.x + ux * 8, sy = p.y + uy * 8, tx = p.x + ux * (into - 4), ty = p.y + uy * (into - 4);
    for (const [k, v] of [["x1", sx], ["y1", sy], ["x2", tx], ["y2", ty]] as const) line.setAttribute(k, v.toFixed(1));
    const nx = -uy, ny = ux;
    head.setAttribute("d", `M${(tx + ux * 4).toFixed(1)} ${(ty + uy * 4).toFixed(1)}L${(tx - ux * 8 + nx * 6).toFixed(1)} ${(ty - uy * 8 + ny * 6).toFixed(1)}L${(tx - ux * 8 - nx * 6).toFixed(1)} ${(ty - uy * 8 - ny * 6).toFixed(1)}Z`);
    const turn = `rotate(${Math.round(Math.atan2(uy, ux) * 180 / Math.PI)}deg)`, arrow = away.el.querySelector<SVGElement>(".icon");
    if (arrow && arrow.style.transform !== turn) arrow.style.transform = turn;
  }

  return { set, paint };
}
