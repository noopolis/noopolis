import { tone, initials } from "./model.js";
import { esc as e, icon } from "./visuals.js";

export function btn(action, label, symbol, cls = "", id = "", only = false) {
  return `<button type="button" class="${cls}${only ? " icon-btn" : ""}" data-action="${action}" data-id="${e(id)}"${only ? ' aria-label="' + e(label) + '" title="' + e(label) + '"' : ""}>${symbol ? icon(symbol) : ""}${only ? "" : e(label)}</button>`;
}
export const count = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
export const kicker = (str) => `<div class="kicker">${e(str)}</div>`;
export const avatar = (s, p) => `<span class="avatar ${tone(s, p)}">${e(initials(p.name))}</span>`;
