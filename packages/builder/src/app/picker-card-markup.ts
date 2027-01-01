import { createElement as h } from "react";
import { pickerGroups, type PickerCard } from "./picker-card.ts";

function cardRow(card: PickerCard, open: boolean) {
  const panel = "early-" + card.choiceId.replace(/[^a-zA-Z0-9_-]/g, "-");
  return h("article", { key: card.choiceId, className: "ns-row" + (open ? " is-open" : ""), role: "listitem",
    "data-early-choice": card.choiceId },
    h("button", { className: "ns-row-trigger", type: "button", "aria-expanded": open, "aria-controls": panel },
      h("div", { className: "ns-thumb-frame" },
        h("img", { className: "ns-thumb", src: card.cover, alt: "", width: 84, height: 52, loading: "lazy", decoding: "async" })),
      h("div", { className: "ns-row-main" },
        h("div", { className: "ns-row-title-line" }, h("strong", { className: "ns-row-name" }, card.name),
          h("span", { className: "ns-kind" }, card.badge), h("span", { className: "ns-mobile-count" }, card.countLabel)),
        h("p", { className: "ns-row-summary" }, card.description)),
      h("div", { className: "ns-row-meta" }, h("span", { className: "ns-count" }, card.countLabel),
        h("span", { className: "ns-place" }, card.placeLabel)),
      h("span", { className: "ns-chevron", "aria-hidden": "true" })),
    h("div", { className: "ns-expand", id: panel, "aria-hidden": !open, inert: !open },
      open && h("div", { className: "ns-expand-inner" },
        h("div", { className: "ns-detail-grid" },
          h("div", { className: "ns-facts-col" },
            h("p", { className: "ns-question" }, card.question),
            h("dl", { className: "ns-facts" }, [
              ["Who", card.who], ["Where & when", card.placeLabel + " · Day 1"], ["Inspect or change", card.inspectChange],
            ].map(([label, fact]) => h("div", { key: label, className: "ns-fact" }, h("dt", null, label), h("dd", null, fact)))),
            h("div", { className: "ns-actions" },
              h("button", { type: "button", className: "ns-btn-primary", "data-picker-launch": card.choiceId },
                "Start " + card.shortName),
              h("button", { type: "button", className: "ns-btn-secondary", "data-picker-options": card.choiceId }, "Options"))),
          h("div", { className: "ns-cover-col" }, h("div", { className: "ns-cover-frame" },
            h("img", { className: "ns-cover", src: card.cover, alt: "", width: 264, height: 165, loading: "lazy", decoding: "async" })))))));
}

export function earlyPickerCards(cards: readonly PickerCard[]) {
  return [
    h("header", { key: "head", className: "ns-head" },
      h("div", { className: "ns-head-copy" }, h("h1", { id: "starter-title", className: "ns-title", tabIndex: -1 }, "Start a simulation"),
        h("p", { className: "ns-subtitle" }, "Open any row to check residents, setting, and start options.")),
      h("div", { className: "ns-filter-bar", role: "tablist", "aria-label": "Filter worlds" },
        [["all", "All"], ["ready", "Ready"], ["cities", "Cities"], ["more", "More"]].map(([id, label]) => {
          const selected = id === "all";
          const count = selected ? cards.length : cards.filter((card) => card.section === id).length;
          return h("button", { key: id, type: "button", role: "tab", "aria-selected": selected, tabIndex: selected ? 0 : -1,
            className: "ns-filter-btn" + (selected ? " is-active" : ""), "data-picker-filter": id }, label,
            h("span", { className: "ns-filter-count" }, count));
        }))),
    h("div", { key: "rows", className: "ns-sections" }, pickerGroups.map(([id, title, note]) =>
      h("section", { key: id, className: "ns-section", "data-picker-group": id },
        h("div", { className: "ns-section-head" }, h("h2", null, title), h("span", null, note)),
        h("div", { className: "ns-list", role: "list" },
          cards.filter((card) => card.section === id).map((card) => cardRow(card, card === cards[0])))))),
  ];
}
