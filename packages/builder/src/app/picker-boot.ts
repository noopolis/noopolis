import { savedPickerCards, type PickerCard } from "./picker-card.ts";
import { showOpeningEditor, warmOpeningFrame } from "./picker-opening.ts";
import { watchPickerCovers } from "./picker-covers.ts";

export { clearOpeningEditor } from "./picker-opening.ts";

let catalog: PickerCard[] | undefined;
export function readCardData(): PickerCard[] {
  if (typeof document === "undefined") return [];
  if (catalog) return catalog;
  const script = document.getElementById("picker-card-data");
  if (!script?.textContent) return [];
  try {
    const data: unknown = JSON.parse(script.textContent);
    return catalog = Array.isArray(data) ? data as PickerCard[] : [];
  } catch {
    return [];
  }
}

function showSaved(frame: HTMLElement, cards: readonly PickerCard[]): void {
  const section = frame.querySelector<HTMLElement>("[data-picker-saved]");
  const key = frame.dataset["workspaceKey"];
  if (!section || !key) return;
  let raw: string | null;
  try { raw = localStorage.getItem(key); } catch { return; }
  const projects = savedPickerCards(raw, cards);
  if (!projects.length) return;
  const list = section.querySelector(".recent-list");
  for (const project of projects) {
    const link = document.createElement("a");
    const place = new URL("canvas/", location.href);
    place.searchParams.set("project", project.id);
    link.href = place.href;
    link.className = "recent-project early-saved-card";
    if (project.active) link.setAttribute("aria-current", "true");
    const pic = document.createElement("img");
    pic.src = project.cover;
    pic.alt = "";
    pic.width = 48;
    pic.height = 30;
    pic.loading = "lazy";
    link.append(pic, project.name);
    list?.append(link);
  }
  section.hidden = false;
}

function filter(frame: HTMLElement, id: string): void {
  for (const button of frame.querySelectorAll<HTMLButtonElement>("[data-picker-filter]")) {
    const selected = id === button.dataset["pickerFilter"];
    button.setAttribute("aria-selected", String(selected));
    button.classList.toggle("is-active", selected);
    button.tabIndex = selected ? 0 : -1;
  }
  for (const section of frame.querySelectorAll<HTMLElement>("[data-picker-group]")) {
    section.hidden = id !== "all" && section.dataset["pickerGroup"] !== id;
  }
  frame.dataset["pickerFilter"] = id;
}

function toggleRow(frame: HTMLElement, target: HTMLElement, card: PickerCard): void {
  const wasOpen = target.classList.contains("is-open");
  const detail = target.querySelector(".ns-expand");
  if (detail && !detail.firstElementChild) {
    const example = frame.querySelector(".ns-expand-inner");
    if (example) {
      const content = example.cloneNode(true) as HTMLElement;
      const question = content.querySelector(".ns-question");
      if (question) question.textContent = card.question;
      const facts = content.querySelectorAll("dd");
      const values = [card.who, card.placeLabel + " · Day 1", card.inspectChange];
      for (const [i, fact] of facts.entries()) fact.textContent = values[i] ?? "";
      const cover = content.querySelector<HTMLImageElement>(".ns-cover");
      if (cover) {
        cover.removeAttribute("src");
        cover.dataset["pickerCover"] = card.cover;
      }
      const launch = content.querySelector<HTMLElement>("[data-picker-launch]");
      const options = content.querySelector<HTMLElement>("[data-picker-options]");
      if (launch) {
        launch.dataset["pickerLaunch"] = card.choiceId;
        launch.textContent = "Start " + card.shortName;
      }
      if (options) options.dataset["pickerOptions"] = card.choiceId;
      detail.append(content);
    }
  }
  for (const row of frame.querySelectorAll<HTMLElement>("[data-early-choice]")) {
    const open = row === target && !wasOpen;
    row.classList.toggle("is-open", open);
    row.querySelector(".ns-row-trigger")?.setAttribute("aria-expanded", String(open));
    const panel = row.querySelector<HTMLElement>(".ns-expand");
    if (panel) {
      panel.setAttribute("aria-hidden", String(!open));
      panel.inert = !open;
    }
  }
  frame.dataset["pickerChoice"] = wasOpen ? "" : target.dataset["earlyChoice"] ?? "";
}

function clearPendingOptions(frame: HTMLElement): void {
  if (frame.dataset["pickerIntent"] !== "options") return;
  const button = frame.querySelector<HTMLButtonElement>('[data-picker-options][aria-busy="true"]');
  if (button) {
    button.disabled = false;
    button.removeAttribute("aria-busy");
    button.textContent = "Options";
  }
  delete frame.dataset["pickerIntent"];
  delete frame.dataset["pickerIntentChoice"];
}

export function startPickerFrame(frame: HTMLElement, warm: () => void, stylesReady?: Promise<unknown>): void {
  const cards = readCardData();
  showSaved(frame, cards);
  if (stylesReady) void stylesReady.then(() => {
    if (frame.isConnected && frame.dataset["pickerIntent"] !== "launch") watchPickerCovers(frame);
  });
  const known = new Map(cards.map((card) => [card.choiceId, card]));
  const choice = new URLSearchParams(location.search).get("choice");
  const selected = choice && known.get(choice);
  const target = selected && [...frame.querySelectorAll<HTMLElement>("[data-early-choice]")]
    .find((row) => row.dataset["earlyChoice"] === choice);
  if (target && selected && !target.classList.contains("is-open")) toggleRow(frame, target, selected);
  const prefetch = (event: Event): void => {
    if (!(event.target instanceof Element)) return;
    const id = event.target.closest<HTMLElement>("[data-early-choice]")?.dataset["earlyChoice"];
    const card = id && known.get(id);
    if (!card) return;
    if (card.kind === "society" && card.layout) void warmOpeningFrame();
    warm();
  };
  frame.addEventListener("pointerover", prefetch, { passive: true });
  frame.addEventListener("pointerdown", prefetch, { passive: true });
  frame.addEventListener("focusin", prefetch);
  frame.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const drawer = event.target.closest("[data-picker-projects], [data-picker-close]");
    if (drawer) {
      const open = drawer.hasAttribute("data-picker-projects");
      frame.querySelector(".workspace-sidebar")?.classList.toggle("is-open", open);
      frame.querySelector("[data-picker-projects]")?.setAttribute("aria-expanded", String(open));
      return;
    }
    const cancel = event.target.closest<HTMLElement>("[data-picker-cancel]");
    if (cancel) {
      cancel.textContent = "Returning…";
      cancel.setAttribute("aria-busy", "true");
      return;
    }
    if (frame.dataset["pickerIntent"] === "launch") return;
    const filterButton = event.target.closest<HTMLButtonElement>("button[data-picker-filter]");
    if (filterButton?.dataset["pickerFilter"]) {
      clearPendingOptions(frame);
      return filter(frame, filterButton.dataset["pickerFilter"]);
    }
    const trigger = event.target.closest(".ns-row-trigger");
    const row = trigger?.closest<HTMLElement>("[data-early-choice]");
    const card = row && known.get(row.dataset["earlyChoice"] ?? "");
    if (row && card) {
      clearPendingOptions(frame);
      warm();
      return toggleRow(frame, row, card);
    }
    const action = event.target.closest<HTMLButtonElement>("[data-picker-launch], [data-picker-options]");
    const choice = action?.dataset["pickerLaunch"] ?? action?.dataset["pickerOptions"];
    if (action && choice && !action.disabled) {
      clearPendingOptions(frame);
      warm();
      frame.dataset["pickerIntentChoice"] = choice;
      const launching = action.hasAttribute("data-picker-launch");
      frame.dataset["pickerIntent"] = launching ? "launch" : "options";
      action.disabled = true;
      action.setAttribute("aria-busy", "true");
      const picked = known.get(choice);
      action.textContent = launching ? "Opening " + (picked?.shortName ?? "project") + "…" : "Loading options…";
      if (launching && picked?.kind === "society" && picked.layout) showOpeningEditor(picked.shortName, picked);
      if (launching && picked?.launch) frame.dispatchEvent(new Event("noopolis:picker-launch", { bubbles: true }));
    }
  });
}
