const shellId = "opening-editor";
let bound = false;

export function clearOpeningEditor(): void {
  const opening = document.getElementById(shellId);
  if (!opening) return;
  const app = document.getElementById("app");
  if (app) app.inert = opening.hasAttribute("data-app-was-inert");
  opening.remove();
}

/** Show the editor frame while the existing action creates and opens the project. */
export function showOpeningEditor(name: string): void {
  const template = document.getElementById("opening-editor-template");
  const app = document.getElementById("app");
  if (!(template instanceof HTMLTemplateElement) || !app || document.getElementById(shellId)) return;
  const opening = template.content.firstElementChild?.cloneNode(true);
  if (!(opening instanceof HTMLElement)) return;
  const title = opening.querySelector(".topbar-project");
  if (title) title.textContent = name;
  const status = document.createElement("span");
  status.className = "sr-only";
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
