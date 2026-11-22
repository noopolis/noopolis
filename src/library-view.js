import { catalog, assetKinds } from "./catalog.js";
import { assetCard } from "./catalog-ui.js";
import { presets } from "./presets.js";
import { demo } from "./model.js";
import { captureTemplate } from "./templates.js";
import { btn } from "./elements.js";
import { templateCard, destinations } from "./preset-panel.js";
import { esc as e, icon } from "./visuals.js";

const sample = demo();
export const societies = [captureTemplate(sample, sample, "society-common-ground")];
const categories = [
  ["societies", "Societies", "globe"],
  ["organizations", "Organizations", "org"],
  ["teams", "Teams", "people"],
  ["server", "MCP servers", "code"],
  ["toolset", "Toolsets", "layers"],
  ["bundle", "Tool bundles", "library"],
  ["personality", "Personalities", "person"],
  ["memory", "Starting memories", "memory"],
  ["saved", "Saved presets", "star"],
];
export function libraryView(data, s, u, shelf = false) {
  const assets = catalog(data);
  const category = categories.find(([id]) => id === u.presetTab) || categories[1];
  const [tab, label] = category;
  const collections = Object.fromEntries(categories.map(([id]) => [id, assets.filter((a) => a.kind === id)]));
  collections.societies = [...societies, ...data.favourites.filter((f) => f.societyPreset)];
  collections.organizations = presets.filter((f) => f.teams.find((t) => t.id === f.root)?.groupType === "Organization");
  collections.teams = presets.filter((f) => !collections.organizations.includes(f));
  collections.saved = data.favourites;
  const items = collections[tab];
  const menu = categories
    .map(
      ([key, name, sym]) =>
        `<button type="button" data-action="preset-tab" data-id="${key}" aria-pressed="${tab === key}" class="${key === tab ? "chosen" : ""}">${icon(sym)}<span>${name}</span><small>${collections[key].length}</small></button>`,
    )
    .join("");
  const target = u.presetParent ?? u.focus;
  const destination =
    '<label class="library-target">Add groups inside <select id="preset-parent">' +
    destinations(s)
      .map(
        ([id, name]) =>
          `<option value="${e(id === s.id ? "" : id)}" ${id === (target || s.id) ? "selected" : ""}>${e(name)}</option>`,
      )
      .join("") +
    "</select></label>";
  const infrastructure = ["server", "toolset", "bundle"].includes(tab);
  const list = items
    .map((v) => (v.kind ? assetCard(v) : templateCard(v, tab === "saved", tab === "societies")))
    .join("");
  const create = assetKinds[tab]
    ? btn("create-asset", "New " + assetKinds[tab].toLowerCase(), "plus", "button outline", tab)
    : "";
  const intro =
    tab === "server"
      ? "Connect a running MCP service. Edit a starter’s endpoint to match your service."
      : tab === "toolset"
        ? "Choose the tools a group can use from one or more servers."
        : tab === "bundle"
          ? "Combine reusable toolsets for a role or a group."
          : tab === "memory"
            ? "Give an agent a starting MEMORY.md document."
            : tab === "personality"
              ? "Give an agent a reusable voice and working style."
              : tab === "societies"
                ? "Open a fresh, independent copy of a complete society."
                : tab === "saved"
                  ? "Reuse the groups and societies you have saved."
                  : "Add a ready-made group to your society.";
  if (shelf)
    return `<aside class="inspector preset-panel" aria-label="Canvas library"><header class="inspect-bar"><div>${icon("library")}<b>Canvas library</b></div>${btn("shelf", "Close library", "x", "", "", true)}</header><div class="shelf-tabs">${menu}</div><div class="shelf-label"><b>${label}</b>${create}</div><div class="preset-list">${list || "<p>No saved presets yet.</p>"}</div><footer class="preset-destination">${!assetKinds[tab] && tab !== "societies" ? destination : ""}<p>${infrastructure ? "Drop an item onto an agent, group or the canvas." : "Drag onto the canvas, or use a card’s button."}</p></footer></aside>`;
  return `<section class="library-page"><header class="library-head"><div>${icon("library")}<h1>Library</h1></div><p>Reusable pieces for your society</p></header><div class="collection-layout"><nav aria-label="Library categories" class="collection-tabs">${menu}</nav><div class="collection-content"><header><div><h2>${label}</h2><p>${intro}</p></div>${create}</header>${!assetKinds[tab] && tab !== "societies" ? destination : ""}<div class="collection-grid">${list || "<p>Star a group or save a society from its menu to keep a preset here.</p>"}</div></div></div></section>`;
}
