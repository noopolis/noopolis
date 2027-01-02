// Plain React elements keep the loading frame available to the static HTML build.
import { createElement as h } from "react";
import { iconPaths, type IconName } from "@noopolis/ui";
import { earlyPickerCards } from "./picker-card-markup.ts";
import type { PickerCard } from "./picker-card.ts";

const status = () => h("p", { className: "ui-sr-only", role: "status" }, "Loading projects…");
const line = (short = false) => h("span", { className: "skeleton skeleton-text" + (short ? " short" : "") });
const block = (name: string) => h("span", { className: "skeleton " + name });
const values = <T>(count: number, make: (key: number) => T) => Array.from({ length: count }, (_, key) => make(key));

const icon = (name: IconName) => h("svg", {
  className: "icon", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: "1.65", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true,
}, h("path", { d: iconPaths[name] }));

export function openingProjects(cards?: readonly PickerCard[]) {
  const picks = cards?.filter((card) => card.section === "ready").slice(0, 4);
  return h("section", { className: "viewport welcome-canvas projects-skeleton" }, status(),
    h("div", { className: "welcome-center" },
      h("header", { className: "canvas-greeting" },
        h("h1", null, "Welcome to Noopolis"), h("p", { "aria-hidden": true }, line())),
      h("section", { className: "our-picks" }, h("h2", null, "Our picks"),
        h("div", { className: "our-picks-grid" }, picks?.length
          ? picks.map((card) => h("a", { key: card.choiceId, className: "skeleton pick-card",
            href: "?start=new&choice=" + encodeURIComponent(card.choiceId) + "#new-simulation", "aria-label": card.name }, card.shortName))
          : values(4, (key) => h("div", { key, className: "skeleton pick-card", "aria-hidden": true })))),
      h("div", { className: "welcome-tools", role: "group", "aria-label": "Start a project" },
        h("a", { className: "start-row society", href: "?start=new#new-simulation", "data-landing-new": "" },
          h("span", { className: "start-row-mark" }, icon("plus")),
          h("strong", null, "New simulation"),
          h("span", { className: "start-row-detail" }, "Start with an empty town, or pick a real city or a ready-made simulation."),
          icon("right")))));
}

function row(key: number, expanded: boolean) {
  return h("article", { key, className: "ns-row" + (expanded ? " is-open" : "") },
    h("div", { className: "ns-row-trigger" }, block("ns-thumb-frame"),
      h("div", { className: "ns-row-main" },
        h("div", { className: "ns-row-title-line" }, h("strong", { className: "ns-row-name" }, line(true)), block("ns-kind")),
        h("p", { className: "ns-row-summary" }, line())),
      h("div", { className: "ns-row-meta" }, line(true)), h("span", { className: "ns-chevron" })),
    expanded && h("div", { className: "ns-expand" },
      h("div", { className: "ns-expand-inner" },
        h("div", { className: "ns-detail-grid" },
          h("div", { className: "ns-facts-col" },
            h("p", { className: "ns-question" }, line()),
            h("dl", { className: "ns-facts" }, values(3, (i) => h("div", { key: i, className: "ns-fact" },
              h("dt", null, line(true)), h("dd", null, line())))),
            h("div", { className: "ns-actions" }, block(""), block(""))),
          h("div", { className: "ns-cover-col" }, block("ns-cover-frame"))))));
}

export function openingScene(cards?: readonly PickerCard[]) {
  if (cards) {
    return h("section", { className: "viewport welcome-canvas v34-scene-canvas early-projects", "aria-label": "New simulation" },
      h("div", { className: "v34-scene-host" }, h("div", { className: "ns-root" },
        h("div", { className: "ns-wrap" }, earlyPickerCards(cards),
          h("div", { className: "ns-load-error", hidden: true },
            h("p", { role: "alert" }, "Could not load the simulation choices."),
            h("button", { type: "button", className: "button quiet" }, "Retry"))))));
  }
  return h("section", { className: "viewport welcome-canvas v34-scene-canvas projects-skeleton", "aria-label": "New simulation" },
    status(),
    h("div", { className: "v34-scene-host" }, h("div", { className: "ns-root" },
      h("div", { className: "ns-wrap" },
        h("header", { className: "ns-head" },
          h("div", { className: "ns-head-copy" }, h("h1", { className: "ns-title" }, "Start a simulation"),
            h("p", { className: "ns-subtitle" }, "Open any row to check residents, setting, and start options.")),
          h("div", { className: "ns-filter-bar", "aria-hidden": "true" }, ["All", "Ready", "Cities", "More"].map((label) =>
            h("span", { key: label, className: "ns-filter-btn" + (label === "All" ? " is-active" : "") }, label, block("ns-filter-count"))))),
        h("div", { className: "ns-load-error", hidden: true },
          h("p", { role: "alert" }, "Could not load the simulation choices."),
          h("button", { type: "button", className: "button quiet" }, "Retry")),
        h("div", { className: "ns-sections", "aria-hidden": "true" },
          h("section", { className: "ns-section" },
            h("div", { className: "ns-section-head" }, h("h2", null, "Ready to run"), h("span", null, "Ready-made societies and scenes")),
            h("div", { className: "ns-list" }, values(4, (i) => row(i, i === 0)))),
          h("section", { className: "ns-section" },
            h("div", { className: "ns-section-head" }, h("h2", null, "Real cities"), h("span", null, "With residents or empty map")),
            h("div", { className: "ns-list" }, values(5, (i) => row(i, false)))))))));
}
