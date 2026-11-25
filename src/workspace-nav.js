import { pageUrl, paletteUrl } from "./routes.js";
import { esc, icon } from "./visuals.js";

const destinations = [
  ["home", "home", "Home"],
  ["map", "nodes", "Canvas"],
  ["agents", "agent", "Agents"],
  ["library", "library", "Library"],
];

export function workspaceNav(u, hasProject) {
  const labeled = u.page === "home";
  const items = destinations.map(([id, symbol, label]) => {
    const name = id === "map" && !labeled ? "Project canvas" : label;
    const cls = labeled ? "welcome-nav-item" : "rail-btn icon-btn";
    const content = icon(symbol) + (labeled ? `<span>${label}</span>` : "");
    if (!hasProject && (id === "map" || id === "agents"))
      return `<button type="button" class="${cls}" disabled aria-label="${name}" title="Open a project to use ${name}">${content}</button>`;
    if (id === "library" && u.page === "map")
      return `<button type="button" class="${cls}${u.shelf ? " active" : ""}" data-action="shelf" aria-expanded="${!!u.shelf}" aria-label="${name}" title="${name}">${content}</button>`;
    const current = u.page === id;
    const url = id === "library" && u.page === "agents" ? paletteUrl() : pageUrl(id);
    return `<a class="${cls}${current ? " active" : ""}" href="${esc(url)}"${current ? ' aria-current="page"' : ""} aria-label="${name}" title="${name}">${content}</a>`;
  });
  return `<nav class="${labeled ? "welcome-nav" : "rail-nav"}" aria-label="Workspace">${items.join("")}</nav>`;
}
