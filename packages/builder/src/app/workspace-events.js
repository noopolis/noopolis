import { bindPresetPanel } from "../workbench/library/index.ts";

export function bindWorkspace(app, dialog, ui, { action, render, clear, toast }) {
  bindPresetPanel(app, ui);
  let lastNodeClick;
  const run = (name, id, pane) => action(name, id, { pane }).catch((error) => toast(error.message));
  app.addEventListener("change", (event) => {
    if (event.target.name === "toolContext") run("tool-context", event.target.value);
    const input = event.target.closest("[data-access]");
    if (input)
      action("access", input.dataset.access, { key: input.value, enabled: input.checked }).catch((err) =>
        toast(err.message),
      );
  });
  app.addEventListener("click", (event) => {
    const b = event.target.closest("button[data-action]");
    if (!b) {
      if (ui.navOpen) {
        ui.navOpen = false;
        render();
      }
      return;
    }
    if (b.matches(".viewport [data-action=select]") && event.detail > 0) {
      const now = performance.now();
      if (lastNodeClick?.id === b.dataset.id && now - lastNodeClick.at < 400) {
        lastNodeClick = null;
        run("configure-node", b.dataset.id);
        return;
      }
      lastNodeClick = { id: b.dataset.id, at: now };
    } else lastNodeClick = null;
    run(b.dataset.action, b.dataset.id, b.closest("[data-pane]")?.dataset.pane);
  });
  document.addEventListener("keydown", (event) => {
    if (dialog.open || event.target.closest?.("dialog") || event.ctrlKey || event.altKey || event.metaKey) return;
    const typing = event.target.matches("input,textarea,select,[contenteditable=true]");
    if (ui.page === "map" && !typing && !event.repeat) {
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        if (ui.shelf) app.querySelector("#component-search")?.focus();
        else run("shelf");
      } else if (
        event.key === "Enter" &&
        (event.target.matches(".viewport") || event.target.closest(".viewport [data-action=select]"))
      ) {
        event.preventDefault();
        run("configure-node", event.target.closest("[data-id]")?.dataset.id || ui.selected);
      }
    }
    if (event.key === "Escape" && ui.page === "home" && ui.start !== "welcome") {
      event.preventDefault();
      return run("starter", "welcome");
    }
    if (event.key === "Escape") clear();
    if (event.key === "Escape" && (ui.navOpen || ui.mobileInspector || ui.shelf)) {
      const wasOpen = ui.shelf;
      ui.mobileInspector = false;
      ui.shelf = false;
      ui.navOpen = false;
      render();
      if (wasOpen) app.querySelector(".add-wrap button")?.focus({ preventScroll: true });
    }
  });
}
