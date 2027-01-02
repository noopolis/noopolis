import type { PickerCard } from "./picker-card.ts";
import { paintOpeningMap, type OpeningMap } from "./picker-opening-map.ts";

const shellId = "opening-editor";
let bound = false;

function openingPicture(card: PickerCard): HTMLElement {
  const picture = document.createElement("div");
  picture.className = "opening-world-cover";
  picture.setAttribute("aria-hidden", "true");
  const cover = document.createElement("img");
  cover.alt = "";
  cover.src = new URL(card.cover, location.href).href;
  const mark = document.createElement("span");
  mark.className = "opening-world-mark";
  mark.textContent = "Drawing the world";
  picture.append(cover, mark);
  if (card.openingMap) {
    const source = new URL(card.openingMap, location.href);
    void fetch(source).then((response) => {
      if (!response.ok) throw Error("City preview unavailable.");
      return response.json() as Promise<OpeningMap>;
    }).then((map) => {
      if (!picture.isConnected) return;
      const canvas = document.createElement("canvas");
      picture.append(canvas);
      const observer = new ResizeObserver(() => {
        if (picture.isConnected) paintOpeningMap(canvas, map);
        else observer.disconnect();
      });
      observer.observe(picture);
    }).catch(() => {});
  }
  return picture;
}

export function handoffOpeningEditor(): void {
  const picture = document.querySelector<HTMLElement>("#opening-editor .opening-world-cover");
  const space = document.querySelector<HTMLElement>('#app [data-pane="world"] .orbit-space');
  if (document.getElementById(shellId)) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  if (picture && space && space.parentElement?.dataset["worldLayer"] !== "meshes") space.append(picture);
  clearOpeningEditor();
}

export function clearOpeningEditor(): void {
  const opening = document.getElementById(shellId);
  if (!opening) return;
  const app = document.getElementById("app");
  if (app) app.inert = opening.hasAttribute("data-app-was-inert");
  opening.remove();
}

/** Show the editor frame while the existing action creates and opens the project. */
export function showOpeningEditor(name: string, card?: PickerCard): void {
  const template = document.getElementById("opening-editor-template");
  const app = document.getElementById("app");
  if (!(template instanceof HTMLTemplateElement) || !app || document.getElementById(shellId)) return;
  const opening = template.content.firstElementChild?.cloneNode(true);
  if (!(opening instanceof HTMLElement)) return;
  const title = opening.querySelector(".opening-project-name");
  if (title) title.textContent = name;
  if (card) opening.querySelector(".orbit-pane")?.append(openingPicture(card));
  if (card?.openingMap) opening.dataset["prioritizeGround"] = "";
  const status = document.createElement("span");
  status.className = "ui-sr-only";
  status.setAttribute("role", "status");
  opening.removeAttribute("aria-busy");
  opening.append(status);
  opening.id = shellId;
  opening.toggleAttribute("data-app-was-inert", app.inert);
  app.inert = true;
  app.before(opening);
  requestAnimationFrame(() => { status.textContent = "Opening " + name + "…"; });
  if (!bound) {
    bound = true;
    window.addEventListener("popstate", clearOpeningEditor);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) clearOpeningEditor();
    });
  }
}
