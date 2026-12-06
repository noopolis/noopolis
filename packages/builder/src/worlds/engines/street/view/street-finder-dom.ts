// The elements of the place finder dialog: its markup, a result row and the dialog's place in the pane.
import { iconPaths, type IconName } from "../../../../ui/index.ts";
import type { PlaceEntry } from "../layout/street-place-index.ts";

const svgNamespace = "http://www.w3.org/2000/svg";

export const finderFilters: readonly (readonly [string, string])[] = [
  ["all", "All"], ["transit", "Transit"], ["neighborhood", "Neighborhoods"],
  ["building", "Buildings"], ["agent", "Agents"], ["vehicle", "Vehicles"], ["park", "Parks"], ["region", "Regions"],
];

const glyphTemplates = new Map<IconName, SVGSVGElement>();

function glyph(name: IconName): SVGSVGElement {
  let template = glyphTemplates.get(name);
  if (!template) {
    template = document.createElementNS(svgNamespace, "svg");
    template.setAttribute("aria-hidden", "true");
    template.setAttribute("focusable", "false");
    template.setAttribute("viewBox", "0 0 24 24");
    template.setAttribute("fill", "none");
    template.setAttribute("stroke", "currentColor");
    template.setAttribute("stroke-width", "1.65");
    template.setAttribute("stroke-linecap", "round");
    template.setAttribute("stroke-linejoin", "round");
    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute("d", iconPaths[name]);
    template.append(path);
    glyphTemplates.set(name, template);
  }
  return template.cloneNode(true) as SVGSVGElement;
}

// A new element with a class, text or children.
function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children);
  return el;
}
function button(className: string | undefined, label: string | undefined, ...children: (Node | string)[]): HTMLButtonElement {
  const el = node("button", className, ...children);
  el.type = "button";
  if (label) el.setAttribute("aria-label", label);
  return el;
}

const typeIcons: Readonly<Partial<Record<string, IconName>>> = { neighborhood: "layers", agent: "agent", park: "park", region: "globe" };

function resultIcon(entry: PlaceEntry): IconName {
  if (entry.type === "transit" || entry.type === "vehicle")
    return entry.mode === "bus" ? "bus" : entry.mode && ["train", "tram"].includes(entry.mode) ? "train" : "car";
  if (entry.type === "building") return entry.kind === "house" ? "home" : "org";
  return typeIcons[entry.type] ?? "compass";
}

export function resultRow(entry: PlaceEntry, id: string): HTMLButtonElement {
  const row = button("place-finder-result", undefined,
    node("span", "finder-result-icon", glyph(resultIcon(entry))),
    node("span", "finder-result-text", node("strong", undefined, entry.name), node("small", undefined, entry.detail)));
  row.id = id;
  row.tabIndex = -1;
  row.dataset["placeId"] = entry.id;
  row.dataset["type"] = entry.type;
  row.title = [entry.name, entry.detail].filter(Boolean).join("\n");
  if (entry.mode) row.dataset["mode"] = entry.mode;
  row.setAttribute("role", "option");
  row.setAttribute("aria-label", entry.name);
  row.setAttribute("aria-selected", "false");
  if (entry.detail) row.setAttribute("aria-description", entry.detail);
  return row;
}

// The filter pills for the kinds of place this map has.
export function filterPills(available: ReadonlySet<string>): HTMLButtonElement[] {
  return finderFilters.filter(([id]) => !["park", "region", "vehicle"].includes(id) || available.has(id)).map(([id, label]) => {
    const pill = button(undefined, undefined, label);
    pill.dataset["filter"] = id;
    pill.setAttribute("aria-pressed", "false");
    return pill;
  });
}

// The dialog's header, filters, map host and result list, under ids that start with the prefix.
export function finderDialog(prefix: string, projectName: string): HTMLDialogElement {
  const dialog = document.createElement("dialog");
  dialog.id = prefix;
  dialog.className = "street-place-finder";
  dialog.setAttribute("aria-labelledby", prefix + "-title");
  const title = node("h2", undefined, "Find a place");
  title.id = prefix + "-title";
  const input = node("input");
  input.type = "search";
  for (const [key, value] of Object.entries({ role: "combobox", "aria-label": "Search places, agents and vehicles",
    placeholder: "Search places, agents and vehicles", "aria-autocomplete": "list", autocomplete: "off", spellcheck: "false",
    "aria-expanded": "true", "aria-controls": prefix + "-results" })) input.setAttribute(key, value);
  const clear = button(undefined, "Clear search", glyph("x"));
  clear.hidden = true;
  const count = node("p", "place-finder-count");
  count.setAttribute("role", "status");
  const follow = button("place-finder-follow", undefined, glyph("target"), "Follow");
  follow.hidden = true;
  const list = node("div", "place-finder-list");
  list.id = prefix + "-results";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Search results");
  list.tabIndex = 0;
  const empty = node("div", "place-finder-empty", node("p"), button(undefined, undefined, "Clear filters"));
  empty.hidden = true;
  const filters = node("div", "place-finder-filters");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Place types");
  dialog.append(
    node("header", "place-finder-header",
      node("div", "place-finder-heading", title, node("small", undefined, projectName)),
      node("div", "place-finder-search", glyph("search"), input, clear),
      button("place-finder-close", "Close finder", glyph("x"))),
    filters,
    node("div", "place-finder-body", node("div", "place-finder-map"),
      node("section", "place-finder-directory", node("div", "place-finder-result-bar", count, follow), list, empty)));
  return dialog;
}

// Anchor the native modal to this World pane, including in split and fullscreen views.
// A very short split on a phone can use the rest of its screen to keep both map and results usable.
export function fitDialog(dialog: HTMLElement, pane: HTMLElement): void {
  const visual = window.visualViewport;
  const viewport = { left: visual?.offsetLeft || 0, top: visual?.offsetTop || 0,
    width: visual?.width || window.innerWidth, height: visual?.height || window.innerHeight };
  const rect = pane.getBoundingClientRect();
  const left = Math.max(rect.left, viewport.left), top = Math.max(rect.top, viewport.top);
  const width = Math.min(rect.right, viewport.left + viewport.width) - left;
  const height = Math.min(rect.bottom, viewport.top + viewport.height) - top;
  const area = width < 290 || (height < 325 && width < 610) ? viewport : { left, top, width, height };
  const gap = area.width < 600 || area.height < 400 ? 6 : 16;
  const w = Math.min(904, area.width - 2 * gap);
  const h = Math.min(w <= 560 ? 700 : 568, area.height - 2 * gap);
  dialog.style.width = Math.max(1, w) + "px";
  dialog.style.height = Math.max(1, h) + "px";
  dialog.style.left = Math.round(area.left + (area.width - w) / 2) + "px";
  dialog.style.top = Math.round(area.top + (area.height - h) / 2) + "px";
}
