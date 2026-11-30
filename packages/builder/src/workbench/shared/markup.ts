// String markup for panes still built as HTML strings. Each helper goes when its last pane is a React component.
import type { CanvasBox } from "@noopolis/model";
import { esc as e, iconMarkup } from "../../ui/index.ts";

export function btn(action: string, label: string, symbol: string, cls = "", id = "", only = false): string {
  return `<button type="button" class="${cls}${only ? " icon-btn" : ""}" data-action="${action}" data-id="${e(id)}"${only ? ' aria-label="' + e(label) + '" title="' + e(label) + '"' : ""}>${symbol ? iconMarkup(symbol) : ""}${only ? "" : e(label)}</button>`;
}
export function handles(box: Pick<CanvasBox, "id" | "ports">, name: string): string {
  return box.ports.map(({ kind, side, offset }) => {
    const label = (kind === "out" ? "Connect from " : "Connect to ") + name + " (" + side + ")";
    return `<button class="port ${kind} flank-${side}" style="--pin-offset:${offset}px" data-port="${kind}" data-side="${side}" data-id="${e(box.id)}" aria-label="${e(label)}" title="${e(label)}"></button>`;
  }).join("");
}
export const kicker = (str: string): string => `<div class="kicker">${e(str)}</div>`;
