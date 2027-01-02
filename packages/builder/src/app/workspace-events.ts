// The page's delegated input: data-action clicks, tool and access changes, and the editor's keyboard keys.
import { bindPresetPanel } from "../workbench/library/index.ts";
import type { ViewState } from "../workbench/shared/index.ts";
import type { Dispatch } from "./shell.ts";

export interface WorkspaceEvents {
  action: Dispatch;
  render: () => void;
  clear: () => void;
  toast: (message: string) => void;
}

const pane = (el: Element): "world" | "canvas" | undefined => {
  const value = el.closest<HTMLElement>("[data-pane]")?.dataset["pane"];
  return value === "world" || value === "canvas" ? value : undefined;
};

/** True while `target` sits in a dropdown whose list is open: Escape then belongs to that list alone. */
export function inOpenPicker(target: EventTarget | null): boolean {
  const select = target instanceof Element ? target.closest("select") : null;
  try {
    return !!select?.matches(":open");
  } catch {
    return false; // A browser without :open draws its pickers outside the page, where Escape never reaches us.
  }
}

export function bindWorkspace(app: HTMLElement, dialog: HTMLDialogElement, ui: ViewState, { action, render, clear, toast }: WorkspaceEvents): void {
  document.addEventListener("noopolis:picker-ready", () => render());
  bindPresetPanel(app, ui);
  // Escape closes only the top thing: an open dropdown closes itself (the browser's own default) and nothing behind it
  // hears the key, so the interior, the panel and the selection stay.
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && inOpenPicker(event.target)) event.stopPropagation();
  }, { capture: true });
  let lastNodeClick: { id: string | undefined; at: number } | null = null;
  const run = (name: string, id?: string, from?: Element): Promise<void> => {
    const label = from instanceof HTMLElement ? from.dataset["mentionLabel"] : undefined;
    const tab = from instanceof HTMLElement ? from.dataset["tab"] : undefined;
    const target = from instanceof HTMLElement ? from.dataset["target"] : undefined;
    return action(name, id, { pane: from && pane(from), ...(label ? { label } : {}), ...(tab ? { tab } : {}), ...(target ? { target } : {}) }).catch((error: unknown) =>
      toast(error instanceof Error ? error.message : String(error)));
  };
  app.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target instanceof HTMLSelectElement && target.name === "toolContext") void run("tool-context", target.value);
    const input = target.closest<HTMLInputElement>("[data-access]");
    if (input)
      action("access", input.dataset["access"], { key: input.value, enabled: input.checked }).catch((err: unknown) =>
        toast(err instanceof Error ? err.message : String(err)),
      );
  });
  app.addEventListener("click", (event) => {
    const b = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button[data-action]") : null;
    if (!b) {
      if (ui.navOpen) {
        ui.navOpen = false;
        render();
      }
      return;
    }
    if (b.matches(".viewport [data-action=select]") && event.detail > 0) {
      const now = performance.now();
      const last = lastNodeClick;
      if (last && last.id === b.dataset["id"] && now - last.at < 400) {
        lastNodeClick = null;
        void run("configure-node", b.dataset["id"]);
        return;
      }
      lastNodeClick = { id: b.dataset["id"], at: now };
    } else lastNodeClick = null;
    void run(b.dataset["action"] ?? "", b.dataset["id"], b);
  });
  // When the last letter key went down: a shortcut letter in the middle of a word is typing, not a command.
  let lastLetter = -Infinity;
  document.addEventListener("keydown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (dialog.open || target?.closest("dialog") || event.ctrlKey || event.altKey || event.metaKey) return;
    const typing = !!target?.matches("input,textarea,select,[contenteditable=true]");
    const letter = event.key.length === 1, now = event.timeStamp, burst = letter && now - lastLetter < 600;
    if (letter) lastLetter = now;
    if (ui.page === "map" && !typing && !event.repeat) {
      // N opens Add to sim only from the canvas or the world the user is working in, never from stray typing.
      if (event.key.toLowerCase() === "n" && !burst && target?.closest(".viewport, .orbit-pane")) {
        event.preventDefault();
        if (ui.shelf) app.querySelector<HTMLElement>("#component-search")?.focus();
        else void run("shelf");
      } else if (
        event.key === "Enter" &&
        target && (target.matches(".viewport") || target.closest(".viewport [data-action=select]"))
      ) {
        event.preventDefault();
        void run("configure-node", target.closest<HTMLElement>("[data-id]")?.dataset["id"] || ui.selected || undefined);
      }
    }
    if (event.key === "Escape" && ui.page === "home" && ui.start !== "welcome") {
      event.preventDefault();
      void run("starter", "welcome");
      return;
    }
    if (event.key === "Escape") clear();
    if (event.key === "Escape" && (ui.navOpen || ui.mobileInspector || ui.shelf)) {
      const wasOpen = ui.shelf;
      ui.mobileInspector = false;
      ui.shelf = false;
      ui.navOpen = false;
      render();
      if (wasOpen) app.querySelector<HTMLElement>(".add-wrap button")?.focus({ preventScroll: true });
    }
  });
}
