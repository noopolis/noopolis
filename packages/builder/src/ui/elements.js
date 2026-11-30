import { initials, portraitOf, tone } from "@noopolis/model";
import { esc as e, icon } from "../core/index.js";
import { robotFaces } from "../robot/index.js";

export function btn(action, label, symbol, cls = "", id = "", only = false) {
  return `<button type="button" class="${cls}${only ? " icon-btn" : ""}" data-action="${action}" data-id="${e(id)}"${only ? ' aria-label="' + e(label) + '" title="' + e(label) + '"' : ""}>${symbol ? icon(symbol) : ""}${only ? "" : e(label)}</button>`;
}
export const count = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);
export function handles(box, name) {
  return box.ports.map(({ kind, side, offset }) => {
    const label = (kind === "out" ? "Connect from " : "Connect to ") + name + " (" + side + ")";
    return `<button class="port ${kind} flank-${side}" style="--pin-offset:${offset}px" data-port="${kind}" data-side="${side}" data-id="${e(box.id)}" aria-label="${e(label)}" title="${e(label)}"></button>`;
  }).join("");
}
export const kicker = (str) => `<div class="kicker">${e(str)}</div>`;
export function portraitTile(i, name) {
  if (!Number.isInteger(i) || i < 0 || i > 8)
    return `<span aria-hidden="true" class="portrait initials">${e(initials(name))}</span>`;
  return `<span aria-hidden="true" class="portrait photo" style="--px:${(i % 3) * 50}%;--py:${Math.floor(i / 3) * 50}%"></span>`;
}
export function actorPortrait(p) {
  return robotFaces
    ? `<canvas class="portrait robot-portrait" data-robot="${e(p.id)}" aria-hidden="true"></canvas>`
    : portraitTile(portraitOf(p), p.name);
}
export const avatar = (s, p) => `<span class="avatar ${tone(s, p)}">${actorPortrait(p)}</span>`;
export const groupIcon = (t) =>
  t.groupType === "Organization"
    ? "map"
    : t.groupType === "Household"
      ? "home"
      : t.groupType === "Circle"
        ? "people"
        : t.groupType === "Mind"
          ? "agent"
        : { blue: "code", coral: "pen", green: "compass", gold: "layers" }[t.color] || "layers";
