import type { PickerCard } from "./picker-card.ts";
import { paintOpeningMap, type OpeningMap } from "./picker-opening-map.ts";

const shellId = "opening-editor";
let bound = false;

const frameId = "opening-editor-template";
let frameRequest: Promise<HTMLElement | undefined> | undefined;

export function warmOpeningFrame(): Promise<HTMLElement | undefined> {
  const cached = document.querySelector<HTMLTemplateElement>("#" + frameId)?.content.firstElementChild;
  if (cached instanceof HTMLElement) return Promise.resolve(cached);
  const asset = document.querySelector<HTMLMetaElement>('meta[name="noopolis-picker-frame"]')?.content;
  if (!asset) return Promise.resolve(undefined);
  return frameRequest ??= fetch(asset).then(async (response) => {
    if (!response.ok) return;
    const frame = new DOMParser().parseFromString(await response.text(), "text/html").body.firstElementChild;
    if (!(frame instanceof HTMLElement)) return;
    const template = document.createElement("template");
    template.id = frameId;
    template.content.append(frame);
    if (!document.getElementById(frameId)) document.head.append(template);
    return frame;
  }).catch(() => undefined).finally(() => { frameRequest = undefined; });
}

function fallbackFrame(): HTMLElement {
  function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...content: Array<HTMLElement | string>): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    node.append(...content);
    return node;
  }
  const header = element("header", "topbar v33-topbar",
    element("div", "v33-crumbs", element("span", "v33-back", "My projects"),
      element("span", "topbar-slash"), element("strong", "topbar-project")));
  const panel = element("section", "map-panel", element("div", "map-stage", element("div", "orbit-pane")));
  panel.dataset["pane"] = "world";
  panel.setAttribute("aria-label", "World view");
  const deck = element("div", "editor-deck", panel);
  deck.dataset["view"] = "3d";
  const frame = element("div", "shell", header, element("main", "work-area", deck));
  frame.dataset["page"] = "map";
  frame.dataset["shell"] = "static";
  return frame;
}

function openingPicture(card: PickerCard): HTMLElement {
  const picture = document.createElement("div");
  picture.className = "opening-world-cover";
  picture.setAttribute("aria-hidden", "true");
  const cover = document.createElement("img");
  cover.alt = "";
  cover.fetchPriority = "high";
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
  app?.querySelector(".ns-root")?.dispatchEvent(new Event("noopolis:picker-covers-resume", { bubbles: true }));
}

/** Show the editor frame while the existing action creates and opens the project. */
export function showOpeningEditor(name: string, card?: PickerCard): void {
  const app = document.getElementById("app");
  if (!app || document.getElementById(shellId)) return;
  const source = document.querySelector<HTMLTemplateElement>("#" + frameId)?.content.firstElementChild;
  const opening = source instanceof HTMLElement ? source.cloneNode(true) as HTMLElement : fallbackFrame();
  const picture = card && openingPicture(card);
  const status = document.createElement("span");
  status.className = "ui-sr-only";
  status.setAttribute("role", "status");
  function paint(markup?: HTMLElement): void {
    if (markup) opening.replaceChildren(...markup.cloneNode(true).childNodes);
    const title = opening.querySelector(".opening-project-name, strong.topbar-project");
    if (title) title.textContent = name;
    if (picture) opening.querySelector(".orbit-pane")?.append(picture);
    opening.append(status);
  }
  paint();
  if (card?.openingMap) opening.dataset["prioritizeGround"] = "";
  opening.removeAttribute("aria-busy");
  if (!source) void warmOpeningFrame().then((markup) => {
    if (markup && opening.isConnected) paint(markup);
  });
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
