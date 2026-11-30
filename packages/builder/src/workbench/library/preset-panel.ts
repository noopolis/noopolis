// Page-wide listeners for Library cards: the chosen destination, and dragging a card onto the canvas.
import type { ViewState } from "../shared/index.ts";

export function bindPresetPanel(app: HTMLElement, u: ViewState): void {
  app.addEventListener("change", (event) => {
    if (event.target instanceof HTMLSelectElement && event.target.id === "preset-parent") u.presetParent = event.target.value;
  });
  app.addEventListener("dragstart", (event) => {
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-preset], [data-asset], [data-new], [data-skin-item]") : null;
    if (!card || !event.dataTransfer) return;
    const { new: added, skinItem, asset, preset } = card.dataset;
    event.dataTransfer.setData(
      "application/x-noopolis",
      added || (skinItem ? "skin:" + skinItem : asset ? "asset:" + asset : "preset:" + preset),
    );
    event.dataTransfer.effectAllowed = "copy";
  });
}
