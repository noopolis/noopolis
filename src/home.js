import { count } from "./elements.js";
import { projectKinds } from "./projects.js";
import { modal } from "./forms.js";
import { canalWard, wardPopulation } from "./canal-ward.js";
import { wardAssembly } from "./ward-assembly.js";
import { captureTemplate } from "./templates.js";

export function chooseWardPreset(preset, create) {
  const assembly = preset.id === "preset-ward-assembly";
  if (!assembly && preset.id !== "society-canal-ward") return false;
  modal("Create " + (assembly ? "Canal Ward Assembly" : "Canal Ward"),
    '<label class="field"><span>Households</span><input name="households" type="number" min="1" max="50" step="1" required value="50" aria-describedby="ward-size"></label><p id="ward-size" class="form-note" aria-live="polite"></p>',
    assembly ? "Create organization" : "Create society", (form) => {
      const size = Number(form.get("households"));
      if (assembly) {
        const project = wardAssembly(size);
        create(captureTemplate(project, project.teams[0], preset.id));
      } else {
        const project = canalWard(size);
        create({ ...preset, name: project.name, societyPreset: project });
      }
    });
  const input = document.querySelector('#dialog [name="households"]');
  const output = document.querySelector("#ward-size");
  input.oninput = () => {
    if (!input.validity.valid) { output.textContent = "Choose 1 to 50 households."; return; }
    const residents = wardPopulation(input.valueAsNumber);
    output.textContent = assembly
      ? count(residents, "scripted voice") + " in two hearing rounds." +
        (residents > 128 ? " District panels compile separately and rehearse together." : "")
      : count(residents, "resident") + " across the ward." +
        (residents > 128 ? " Spawnfile supports up to 128 residents in a single compiled organization." : "");
  };
  input.oninput();
  return true;
}

export function showStarter(id, ui, render, app) {
  const previous = ui.start;
  if (location.hash === "#saved-projects" && id !== "saved") {
    const url = new URL(location.href);
    url.hash = "";
    history.replaceState(history.state, "", url);
  }
  if (id === "presets" && Object.hasOwn(projectKinds, previous)) ui.starterType = previous;
  ui.start = id;
  ui.navOpen = false;
  render();
  const target =
    id === "saved"
      ? "#saved-search"
      : id === "presets"
        ? ".starter-tabs [aria-pressed=true]"
        : id === "welcome"
          ? `[data-action="starter"][data-id="${previous}"]`
          : "#blank-project [name=name]";
  const el =
    [...app.querySelectorAll(target)].find((node) => node.getClientRects().length) ||
    app.querySelector(".welcome-tools button");
  el?.focus({ preventScroll: true });
}
