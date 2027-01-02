// The app shell as static markup: the chrome of each page (top bar, sidebar or the agents page's rail, work area,
// the world stage and its dock) with skeleton blocks shaped like the content still to come. The build renders it into every
// page's HTML and the dev server into index.html, so the first paint needs no JavaScript; the app then renders
// over it. It uses the real chrome's class names, so the layout never moves when the app takes over. Plain
// React.createElement and no imports beyond React, the plain helpers of ui/ and the plain view labels, because the
// Vite config loads it in plain Node.
import { createElement as h, Fragment, type ReactElement } from "react";
import { iconPaths, type IconName } from "@noopolis/ui";
import { openingScene, openingProjects } from "./projects-skeleton.ts";
import type { PickerCard } from "./picker-card.ts";
import { WORKSPACE_VIEWS } from "./view-labels.ts";

export type ShellPage = "home" | "library" | "about" | "map" | "agents";

const block = (className: string, key?: number): ReactElement => h("span", { className: "skeleton " + className, key });
const blocks = (count: number, className: string): ReactElement[] => Array.from({ length: count }, (_, i) => block(className, i));
const brand = (): ReactElement => h("span", { className: "brand" }, h("b", null, "Noopolis"));
const links: [ShellPage, IconName, string][] = [["home", "home", "Projects"], ["library", "library", "Library"], ["about", "book", "About"]];
const glyph = (name?: IconName): ReactElement => h("svg", {
  className: "icon", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: "1.65", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true",
}, name ? h("path", { d: iconPaths[name] }) : null);

function browse(page: ShellPage, scene = false, cards?: readonly PickerCard[]): ReactElement {
  return h("div", { className: "shell browse-shell", id: scene ? "new-simulation" : undefined, "data-page": page, "data-shell": "static", "data-home-mode": scene ? "scene" : undefined,
    "aria-busy": page !== "home" || undefined, "data-early-picker": scene && cards ? "" : undefined },
    h("header", { className: "topbar" }, brand(), scene && [
      cards
        ? h("button", { key: "projects", className: "v34-projects-trigger", type: "button", "data-picker-projects": "",
          "aria-expanded": false }, glyph("open"), "Projects")
        : h("span", { key: "projects", className: "v34-projects-trigger", "aria-hidden": "true" }, glyph("open"), "Projects"),
      h("span", { key: "divider", className: "v34-divider", "aria-hidden": "true" }),
      h("span", { key: "crumb", className: "v34-crumb" }, "New simulation"),
      h("span", { key: "controls", className: "v34-topbar-end", "aria-hidden": cards ? undefined : "true" },
        cards ? h("a", { className: "v34-cancel-btn", href: "./", "data-picker-cancel": "" }, "Cancel")
          : h("span", { className: "v34-cancel-btn" }, "Cancel")),
    ]),
    h("aside", { className: "workspace-sidebar", "aria-label": "Workspace sidebar" },
      scene && cards && h("div", { className: "v34-drawer-close-row early-drawer-close" },
        h("button", { type: "button", className: "v34-close-btn", "aria-label": "Close projects", "data-picker-close": "" }, glyph("x"))),
      h("nav", { className: "workspace-links", "aria-label": "Workspace" }, links.map(([id, name, label]) =>
        h(page === "home" ? "a" : "span", {
          key: id, href: page !== "home" ? undefined : id === "home" ? "./" : "./" + id + "/",
          className: "workspace-link" + (id === page ? " active" : ""),
          "aria-current": id === page ? "page" : undefined,
        }, glyph(name), h("span", null, label)))),
      scene && cards && h("section", { className: "saved-projects", "data-picker-saved": "", hidden: true },
        h("header", { className: "projects-head" }, h("h2", null, "Your projects")),
        h("div", { className: "recent-list" })),
      h("div", { className: "sidebar-footer" },
        h("span", { className: "workspace-link sidebar-settings-btn" }, glyph("cog"), h("span", null, "Settings")))),
    h("main", { className: "work-area" }, page === "home" && (scene ? openingScene(cards) : openingProjects(cards))));
}

// The project actions keep their size while the editor loads.
const action = (label: string, className: string, name: IconName): ReactElement =>
  h("button", { type: "button", className: "button project-action " + className, disabled: true, tabIndex: -1 }, glyph(name), h("span", null, label));
const actions = (): ReactElement => h("div", { className: "header-actions", "aria-hidden": "true" },
  action("Export", "v33-export-btn", "export"),
  h("button", { type: "button", className: "button project-action v33-settings-btn", disabled: true, tabIndex: -1 }, glyph("settings")));
// The V33 project trail: back to My projects, then the project name still to come.
const crumbs = (opening: boolean): ReactElement => h("div", { className: "v33-crumbs", "aria-hidden": "true" },
  h("span", { className: "v33-back" }, glyph("left"), h("span", null, "My projects")),
  h("span", { className: "topbar-slash" }),
  h("div", { className: "topbar-project" }, opening
    ? h("button", { type: "button", className: "v33-project-trigger", disabled: true }, h("span", { className: "opening-project-name project-nameplate" }), glyph("down"))
    : block("skeleton-name")));
const rail = (): ReactElement => h("aside", { className: "rail" },
  h("div", { className: "rail-top" },
    h("nav", { className: "rail-nav" }, blocks(3, "skeleton-icon rail-btn")),
    h("nav", { className: "rail-nav" }, blocks(3, "skeleton-icon rail-btn"))),
  h("div", { className: "rail-bottom" }, block("skeleton-icon rail-btn")));
// The world card's title and summary lines, at the size of their text.
const card = (): ReactElement => h("header", { className: "map-title world-card" },
  h("div", { className: "title-line" }, h("h1", { className: "canvas-heading" }, h("span", { className: "skeleton skeleton-text" }, " "))),
  h("p", null, h("span", { className: "skeleton skeleton-text short" }, " ")));

const tools = (): ReactElement => {
  const items = [["search", "Find"], ["cube", "Build"], ["vitals", "Measure"]] as const;
  return h("div", { className: "v33-tools-host", "aria-hidden": "true" },
    h("div", { className: "v33-tools-bar" }, items.map(([name, label]) =>
      h("button", { key: name, type: "button", className: "v33-tool-btn", disabled: true }, glyph(name), label))));
};

// The World page has no rail: the playback bar, minimap and toolbar float over the full-width world.
function openingDock(): ReactElement {
  const button = (className: string, ...content: ReactElement[]): ReactElement =>
    h("button", { type: "button", className, disabled: true }, ...content);
  return h("div", { className: "skeleton-dock opening-playback", "aria-hidden": "true" },
    h("div", { className: "live-strip v33-live-strip" },
      h("div", { className: "v33-transport" },
        button("live-play", h("svg", { className: "v33-bar-glyph", viewBox: "0 0 24 24", fill: "currentColor" },
          h("path", { d: "M8 5L19 12L8 19Z" }))),
        button("live-clock", h("span", { className: "live-clock-readout" },
          h("b", { className: "live-time" }, "--:--"), h("span", { className: "live-run-state" }, "Opening"))),
        h("div", { className: "v33-speed-wrap" }, button("v33-speed-trigger", h("span", null, "60×"), glyph("down")))),
      button("live-timeline-toggle v33-wave-toggle", glyph("timeline"), h("span", { className: "v33-wave-label" }, "Timeline")),
      h("div", { className: "v33-live-utilities" },
        button("live-events", glyph("menu"), h("span", null, "Events")),
        button("v33-session-btn", glyph("settings"), h("span", { className: "v33-setup-long" }, "Run setup"),
          h("span", { className: "v33-setup-short" }, "Setup")))));
}

function editor(page: ShellPage, opening: boolean): ReactElement {
  return h("div", { className: "shell", "data-page": page, "data-shell": "static", "aria-busy": "true" },
    h("header", { className: "topbar v33-topbar" }, crumbs(opening),
      page === "map" && h("div", { className: "view-picker header-picker", "aria-hidden": "true" }, WORKSPACE_VIEWS.map(([, label, name, short], i) =>
        h("button", { key: label, type: "button", className: i ? "" : "chosen", disabled: true, tabIndex: -1 }, glyph(name),
          short ? [h("span", { key: "name", className: "view-name" }, label), h("span", { key: "short", className: "view-short" }, short)] : label))),
      actions()),
    page === "agents" && rail(),
    h("main", { className: "work-area" },
      h("div", { className: "editor-deck", "data-view": "3d" },
        h("section", { className: "map-panel", "data-pane": "world", "aria-label": "World view" },
          h("div", { className: "map-stage" },
            h("div", { className: "orbit-pane" }, h("div", { className: "world-hud" }, card())),
            opening ? openingDock() : h("div", { className: "skeleton-dock" }, block("skeleton-play"), block("skeleton-line"))),
          page === "map" && tools()))));
}

/** The static shell of one page. */
export function shellSkeleton(page: ShellPage, cards?: readonly PickerCard[], opening = false): ReactElement {
  if (page === "home") return h(Fragment, null, browse(page, false, cards), browse(page, true, cards));
  return page === "map" || page === "agents" ? editor(page, opening) : browse(page);
}
