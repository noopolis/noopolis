import type { Society } from "@noopolis/model";
import type { WorldDressing } from "../../../contract/world-engine.ts";
import { createPlaceIndex, searchPlaces, type PlaceEntry, type TrackedVehicle } from "../layout/street-place-index.ts";
import { finderGeometry } from "../layout/street-finder-geometry.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import { createFinderMap, type FinderMap } from "./street-finder-map.ts";
import { filterPills, finderDialog, finderFilters, fitDialog, resultRow } from "./street-finder-dom.ts";
import type { ActorPose } from "./street-view-types.ts";

let serial = 0;


// What the finder needs of the view it opens in.
export interface PlaceFinderOptions {
  pane: HTMLElement;
  button: HTMLElement;
  city: StreetScene;
  project: Society;
  dressing: WorldDressing;
  onOpen?(): void;
  onChoose(entry: PlaceEntry): void;
  onFollow?(entry: PlaceEntry): void;
  getAgentPosition?: ((id: string) => ActorPose | null | undefined) | undefined;
  getVehicles?: (() => ReadonlyMap<string, TrackedVehicle> | undefined) | undefined;
  getVehiclePosition?: ((id: string) => ActorPose | null | undefined) | undefined;
}
export interface StreetPlaceFinder {
  open(focusSearch?: boolean): void;
  close(returnFocus?: boolean): void;
  refresh(): void;
  dispose(): void;
}

export function createStreetPlaceFinder({ pane, button, city, project, dressing, onOpen, onChoose, onFollow, getAgentPosition, getVehicles, getVehiclePosition }: PlaceFinderOptions): StreetPlaceFinder {
  const prefix = "street-finder-" + ++serial, dialog = finderDialog(prefix, project.name);
  const abort = new AbortController(), { signal } = abort;
  if ("requestIdleCallback" in globalThis) {
    const warm = requestIdleCallback(() => { finderGeometry(city); }, { timeout: 2000 });
    signal.addEventListener("abort", () => { cancelIdleCallback(warm); }, { once: true });
  }
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-controls", prefix);
  button.setAttribute("aria-expanded", "false");

  const find = <T extends Element>(selector: string): T => {
    const found = dialog.querySelector<T>(selector);
    if (!found) throw new Error("The place finder has no " + selector);
    return found;
  };
  const input = find<HTMLInputElement>("input"), clearSearch = find<HTMLButtonElement>(".place-finder-search button");
  const list = find<HTMLElement>("[role=listbox]");
  const filterBar = find<HTMLElement>(".place-finder-filters"), count = find<HTMLElement>("[role=status]");
  const empty = find<HTMLElement>(".place-finder-empty"), follow = find<HTMLButtonElement>(".place-finder-follow");
  const rows = new Map<string, HTMLButtonElement>(), heading = find<HTMLElement>("h2");
  heading.tabIndex = -1;
  let entries: PlaceEntry[] | undefined, byId = new Map<string, PlaceEntry>(), matches: readonly PlaceEntry[] = [];
  let matched = new Set<string>(), type = "all", active: string | null = null, keyboard: string | null = null;
  let map: FinderMap | null = null, sizing: ResizeObserver | null = null, vehicleIds = new Set<string>();
  const entryOf = (id: string | null | undefined): PlaceEntry | undefined => id ? byId.get(id) : undefined;

  function makeIndex(): boolean {
    const fleet = getVehicles?.();
    if (entries && (fleet?.size || 0) === vehicleIds.size &&
        (!fleet || Array.from(fleet.keys()).every(id => vehicleIds.has(id)))) return false;
    const index = createPlaceIndex(city, project, fleet, dressing);
    // The map keeps this array while it is open. A new observation can add or remove a vehicle.
    if (entries) entries.splice(0, entries.length, ...index.entries);
    else entries = index.entries;
    byId = index.byId;
    vehicleIds = new Set(fleet?.keys());
    const nextIds = new Set<string>();
    for (const [i, entry] of entries.entries()) {
      nextIds.add(entry.id);
      const existing = rows.get(entry.id);
      if (existing) {
        existing.id = prefix + "-result-" + i;
        existing.setAttribute("aria-selected", "false");
      } else {
        rows.set(entry.id, resultRow(entry, prefix + "-result-" + i));
      }
    }
    for (const id of rows.keys()) if (!nextIds.has(id)) rows.delete(id);
    active = null;
    input.removeAttribute("aria-activedescendant");
    list.removeAttribute("aria-activedescendant");
    filterBar.replaceChildren(...filterPills(new Set(entries.map(entry => entry.type))));
    return true;
  }

  function drawMap(): void {
    const entry = entryOf(active);
    follow.hidden = !onFollow || !entry || (entry.type !== "vehicle" && entry.type !== "agent");
    if (entry && !follow.hidden) follow.setAttribute("aria-label", "Follow " + entry.name);
    map?.update({ matches, activeId: active, query: input.value.trim(), type }); }

  function mark(id: string | null, reveal = false): void {
    const next = id !== null && matched.has(id) ? id : null;
    if (active === next) return;
    if (active !== null) rows.get(active)?.setAttribute("aria-selected", "false");
    active = next;
    const row = active === null ? undefined : rows.get(active);
    if (row) {
      row.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", row.id);
      list.setAttribute("aria-activedescendant", row.id);
      if (reveal) {
        const top = row.offsetTop, bottom = top + row.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      }
    } else {
      input.removeAttribute("aria-activedescendant");
      list.removeAttribute("aria-activedescendant");
    }
    drawMap();
  }

  function results(): void {
    const query = input.value.trim();
    matches = searchPlaces(entries ?? [], query, type);
    matched = new Set(matches.map(entry => entry.id));
    keyboard = query && matches.length ? matches[0]?.id ?? null : null;
    list.replaceChildren(...matches.flatMap(entry => rows.get(entry.id) ?? []));
    list.scrollTop = 0;
    list.hidden = !matches.length;
    const noun = matches.length === 1 ? "result" : "results";
    count.textContent = matches.length.toLocaleString() + " " + noun;
    empty.hidden = !!matches.length;
    if (!matches.length) {
      const message = find<HTMLElement>(".place-finder-empty p"), clear = find<HTMLButtonElement>(".place-finder-empty button");
      message.textContent = query ? "No matches for “" + query + "”." :
        type === "transit" ? "No stations or stops on this map." : type === "all" ? "This world has no mapped places yet." :
          "No " + (finderFilters.find(([id]) => id === type)?.[1] ?? "").toLowerCase() + " on this map.";
      clear.hidden = !query && type === "all";
    }
    clearSearch.hidden = !input.value;
    for (const pill of filterBar.children) pill.setAttribute("aria-pressed", String(pill instanceof HTMLElement && pill.dataset["filter"] === type));
    if (active === keyboard) drawMap();
    else mark(keyboard);
  }

  function close(returnFocus = true): void {
    if (!dialog.open) return;
    sizing?.disconnect();
    sizing = null;
    map?.dispose();
    map = null;
    window.removeEventListener("resize", resize);
    window.visualViewport?.removeEventListener("resize", resize);
    window.visualViewport?.removeEventListener("scroll", resize);
    button.setAttribute("aria-expanded", "false");
    dialog.close();
    if (returnFocus && button.isConnected) button.focus({ preventScroll: true });
  }

  function choose(id: string | undefined): void {
    if (!id || !matched.has(id)) return;
    const entry = byId.get(id);
    close();
    if (entry) onChoose(entry);
  }

  function resize(): void {
    if (dialog.open) fitDialog(dialog, pane);
  }

  function open(focusSearch = true): void {
    if (dialog.open) { input.focus({ preventScroll: true }); return; }
    onOpen?.();
    makeIndex();
    if (!dialog.isConnected) pane.append(dialog);
    type = "all"; input.value = "";
    fitDialog(dialog, pane);
    // Opening the atlas by touch leaves the full map visible until the user taps search.
    heading.autofocus = !focusSearch; input.autofocus = focusSearch;
    dialog.showModal();
    button.setAttribute("aria-expanded", "true");
    (focusSearch ? input : heading).focus({ preventScroll: true });
    map = createFinderMap(find(".place-finder-map"), city, entries ?? [], {
      onPick: choose, onPreview: id => mark(id ?? keyboard, id != null), deferUpdate: true,
      ...(getAgentPosition && { getAgentPosition }),
      ...(getVehiclePosition && { getVehiclePosition }),
    });
    results();
    sizing = new ResizeObserver(resize);
    sizing.observe(pane);
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
  }

  function navigate(event: KeyboardEvent): void {
    if (!matches.length || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (direction) {
      const previous = keyboard ? matches.findIndex(entry => entry.id === keyboard) : direction > 0 ? -1 : 0;
      keyboard = matches[(previous + direction + matches.length) % matches.length]?.id ?? null;
      mark(keyboard, true);
    } else if (event.key === "Enter" || (event.key === " " && event.target === list)) choose(active ?? matches[0]?.id);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  button.addEventListener("click", event => {
    if (dialog.open) return close();
    const touch = (event instanceof PointerEvent && event.pointerType === "touch") || (event.detail > 0 && matchMedia("(pointer:coarse)").matches);
    open(!touch);
  }, { signal });
  // The toolbox shows the finder as a search bar: typing on it starts the search.
  button.addEventListener("keydown", event => {
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey || event.key === " ") return;
    event.preventDefault();
    open(true);
    input.value = event.key;
    results();
  }, { signal });
  find(".place-finder-close").addEventListener("click", () => close(), { signal });
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.isComposing) {
      event.preventDefault(); event.stopPropagation(); close();
    }
  }, { signal });
  dialog.addEventListener("cancel", e => { e.preventDefault(); e.stopPropagation(); close(); }, { signal });
  dialog.addEventListener("close", e => e.stopPropagation(), { signal });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  }, { signal });
  input.addEventListener("input", results, { signal });
  input.addEventListener("keydown", navigate, { signal });
  list.addEventListener("keydown", navigate, { signal });
  clearSearch.addEventListener("click", () => { input.value = ""; results(); input.focus(); }, { signal });
  follow.addEventListener("click", () => {
    const entry = entryOf(active);
    if (entry) { close(); onFollow?.(entry); }
  }, { signal });
  filterBar.addEventListener("click", event => {
    const pill = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-filter]") : null;
    if (pill) { type = pill.dataset["filter"] ?? "all"; results(); }
  }, { signal });
  const resultId = (event: Event): string | undefined =>
    event.target instanceof Element ? event.target.closest<HTMLElement>("[data-place-id]")?.dataset["placeId"] : undefined;
  list.addEventListener("pointermove", event => { if (event.pointerType !== "touch") mark(resultId(event) ?? keyboard); }, { signal });
  list.addEventListener("click", event => choose(resultId(event)), { signal });
  find(".place-finder-empty button").addEventListener("click", () => { type = "all"; input.value = ""; results(); input.focus(); }, { signal });

  return {
    open, close,
    refresh(): void {
      if (!map) return;
      if (makeIndex()) {
        if (type === "vehicle" && !vehicleIds.size) type = "all";
        results();
      } else map.refresh();
    },
    dispose(): void { close(false); abort.abort(); dialog.remove(); },
  };
}
