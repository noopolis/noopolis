// @ts-nocheck
import { createFinderMap } from "./street-finder-map.ts";
import { createPlaceIndex, searchPlaces } from "../layout/street-place-index.ts";
import { esc, iconPaths } from "../../../../ui/index.ts";

const filters = [
  ["all", "All"], ["transit", "Transit"], ["neighborhood", "Neighborhoods"],
  ["building", "Buildings"], ["agent", "Agents"], ["vehicle", "Vehicles"], ["park", "Parks"], ["region", "Regions"],
];
let serial = 0;

function glyph(name) {
  return '<svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' + iconPaths[name] + '"/></svg>';
}

function resultIcon(entry) {
  if (entry.type === "transit" || entry.type === "vehicle")
    return entry.mode === "bus" ? "bus" : ["train", "tram"].includes(entry.mode) ? "train" : "car";
  if (entry.type === "building") return entry.kind === "house" ? "home" : "org";
  return { neighborhood: "layers", agent: "agent", park: "park", region: "globe" }[entry.type] || "compass";
}

function resultRow(entry, id) {
  const row = document.createElement("button");
  row.type = "button";
  row.id = id;
  row.tabIndex = -1;
  row.className = "place-finder-result";
  row.dataset.placeId = entry.id;
  row.dataset.type = entry.type;
  row.title = [entry.name, entry.detail].filter(Boolean).join("\n");
  if (entry.mode) row.dataset.mode = entry.mode;
  row.setAttribute("role", "option");
  row.setAttribute("aria-label", entry.name);
  row.setAttribute("aria-selected", "false");
  if (entry.detail) row.setAttribute("aria-description", entry.detail);
  row.innerHTML = '<span class="finder-result-icon">' + glyph(resultIcon(entry)) + '</span><span class="finder-result-text">' +
    '<strong>' + esc(entry.name) + '</strong><small>' + esc(entry.detail) + '</small></span>';
  return row;
}

// Anchor the native modal to this World pane, including in split and fullscreen views.
// A very short split on a phone can use the rest of its screen to keep both map and results usable.
function fitDialog(dialog, pane) {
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

export function createStreetPlaceFinder({ pane, button, city, project, dressing, onOpen, onChoose, onFollow, getAgentPosition, getVehicles }) {
  const prefix = "street-finder-" + ++serial, dialog = document.createElement("dialog");
  const abort = new AbortController(), { signal } = abort;
  dialog.id = prefix;
  dialog.className = "street-place-finder";
  dialog.setAttribute("aria-labelledby", prefix + "-title");
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-controls", prefix);
  button.setAttribute("aria-expanded", "false");
  dialog.innerHTML = '<header class="place-finder-header"><div class="place-finder-heading"><h2 id="' + prefix +
    '-title">Find a place</h2><small>' + esc(project.name) + '</small></div>' +
    '<div class="place-finder-search">' + glyph("search") + '<input type="search" role="combobox" ' +
    'aria-label="Search places, agents and vehicles" placeholder="Search places, agents and vehicles" aria-autocomplete="list" ' +
    'autocomplete="off" spellcheck="false" aria-expanded="true" aria-controls="' + prefix + '-results">' +
    '<button type="button" aria-label="Clear search" hidden>' + glyph("x") + '</button></div>' +
    '<button type="button" class="place-finder-close" aria-label="Close finder">' + glyph("x") + '</button></header>' +
    '<div class="place-finder-filters" role="group" aria-label="Place types"></div>' +
    '<div class="place-finder-body"><div class="place-finder-map"></div><section class="place-finder-directory">' +
    '<div class="place-finder-result-bar"><p class="place-finder-count" role="status"></p>' +
    '<button type="button" class="place-finder-follow" hidden>' + glyph("target") + 'Follow</button></div><div class="place-finder-list" id="' + prefix +
    '-results" role="listbox" aria-label="Search results" tabindex="0"></div>' +
    '<div class="place-finder-empty" hidden><p></p><button type="button">Clear filters</button></div></section></div>';

  const find = selector => dialog.querySelector(selector);
  const input = find("input"), clearSearch = find(".place-finder-search button"), list = find("[role=listbox]");
  const filterBar = find(".place-finder-filters"), count = find("[role=status]"), empty = find(".place-finder-empty");
  const follow = find(".place-finder-follow");
  const rows = new Map(), heading = find("h2");
  heading.tabIndex = -1;
  let entries, byId, matches = [], matched = new Set(), type = "all", active = null, keyboard = null;
  let map, sizing, vehicleIds = new Set();

  function makeIndex() {
    const fleet = getVehicles?.();
    if (entries && (fleet?.size || 0) === vehicleIds.size &&
        (!fleet || Array.from(fleet.keys()).every(id => vehicleIds.has(id)))) return false;
    const index = createPlaceIndex(city, project, fleet, dressing);
    // The map keeps this array while it is open. A new observation can add or remove a vehicle.
    if (entries) entries.splice(0, entries.length, ...index.entries);
    else entries = index.entries;
    byId = index.byId;
    vehicleIds = new Set(fleet?.keys());
    rows.clear();
    active = null;
    input.removeAttribute("aria-activedescendant");
    list.removeAttribute("aria-activedescendant");
    for (const [i, entry] of entries.entries()) {
      rows.set(entry.id, resultRow(entry, prefix + "-result-" + i));
    }
    const available = new Set(entries.map(entry => entry.type));
    filterBar.innerHTML = filters.filter(([id]) => !["park", "region", "vehicle"].includes(id) || available.has(id))
      .map(([id, label]) => '<button type="button" data-filter="' + id + '" aria-pressed="false">' + label + '</button>').join("");
    return true;
  }

  function drawMap() {
    const entry = byId?.get(active);
    follow.hidden = !onFollow || !entry || (entry.type !== "vehicle" && entry.type !== "agent");
    if (!follow.hidden) follow.setAttribute("aria-label", "Follow " + entry.name);
    map?.update({ matches, activeId: active, query: input.value.trim(), type }); }

  function mark(id, reveal = false) {
    const next = matched.has(id) ? id : null;
    if (active === next) return;
    if (active !== null) rows.get(active).setAttribute("aria-selected", "false");
    active = next;
    const row = rows.get(active);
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

  function results() {
    const query = input.value.trim();
    matches = searchPlaces(entries, query, type);
    matched = new Set(matches.map(entry => entry.id));
    keyboard = query && matches.length ? matches[0].id : null;
    list.replaceChildren(...matches.map(entry => rows.get(entry.id)));
    list.scrollTop = 0;
    list.hidden = !matches.length;
    const noun = matches.length === 1 ? "result" : "results";
    count.textContent = matches.length.toLocaleString() + " " + noun;
    empty.hidden = !!matches.length;
    if (!matches.length) {
      empty.querySelector("p").textContent = query ? "No matches for “" + query + "”." :
        type === "transit" ? "No stations or stops on this map." : type === "all" ? "This world has no mapped places yet." :
          "No " + filters.find(([id]) => id === type)[1].toLowerCase() + " on this map.";
      empty.querySelector("button").hidden = !query && type === "all";
    }
    clearSearch.hidden = !input.value;
    for (const pill of filterBar.children) pill.setAttribute("aria-pressed", String(pill.dataset.filter === type));
    if (active === keyboard) drawMap();
    else mark(keyboard);
  }

  function close(returnFocus = true) {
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

  function choose(id) {
    if (!matched.has(id)) return;
    const entry = byId.get(id);
    close();
    onChoose(entry);
  }

  function resize() {
    if (dialog.open) fitDialog(dialog, pane);
  }

  function open(focusSearch = true) {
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
    map = createFinderMap(find(".place-finder-map"), city, entries, {
      onPick: choose, onPreview: id => mark(id ?? keyboard, id != null), getAgentPosition, getVehiclePosition: id => getVehicles?.()?.get(id),
    });
    results();
    sizing = new ResizeObserver(resize);
    sizing.observe(pane);
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
  }

  function navigate(event) {
    if (!matches.length || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (direction) {
      const previous = keyboard ? matches.findIndex(entry => entry.id === keyboard) : direction > 0 ? -1 : 0;
      keyboard = matches[(previous + direction + matches.length) % matches.length].id;
      mark(keyboard, true);
    } else if (event.key === "Enter" || (event.key === " " && event.target === list)) choose(active ?? matches[0].id);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  button.addEventListener("click", event => {
    if (dialog.open) return close();
    const touch = event.pointerType === "touch" || (event.detail > 0 && matchMedia("(pointer:coarse)").matches);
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
    const entry = byId.get(active);
    if (entry) { close(); onFollow(entry); }
  }, { signal });
  filterBar.addEventListener("click", event => {
    const pill = event.target.closest("[data-filter]");
    if (pill) { type = pill.dataset.filter; results(); }
  }, { signal });
  const resultId = event => event.target.closest("[data-place-id]")?.dataset.placeId;
  list.addEventListener("pointermove", event => { if (event.pointerType !== "touch") mark(resultId(event) ?? keyboard); }, { signal });
  list.addEventListener("click", event => choose(resultId(event)), { signal });
  empty.querySelector("button").addEventListener("click", () => { type = "all"; input.value = ""; results(); input.focus(); }, { signal });

  return {
    open, close,
    refresh() {
      if (!map) return;
      if (makeIndex()) {
        if (type === "vehicle" && !vehicleIds.size) type = "all";
        results();
      } else map.refresh();
    },
    dispose() { close(false); abort.abort(); dialog.remove(); },
  };
}
