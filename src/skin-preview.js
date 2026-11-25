import { presets } from "./presets.js";
import { societyPresets } from "./projects.js";
import { rendererRegistry } from "./renderers/index.js";
import { libraryDesign, sceneThumbnail } from "./scene-thumbnail.js";

export function skinExample(id) {
  const skin = rendererRegistry.get(id);
  if (!skin) return;
  const matches = item => item.id === skin.previewTemplate;
  const template = societyPresets.find(matches) || presets.find(matches);
  const project = libraryDesign(template);
  return { project, label: skin.name + " preview of " + project.name, caption: "Example · " + project.name };
}

// The project and group dialogs still use native form fields.
export function bindSkinPreview(select) {
  const figure = document.createElement("figure");
  figure.className = "skin-sample";
  figure.innerHTML = '<span class="world-cover"><img alt=""></span><figcaption></figcaption>';
  select.closest("label").after(figure);
  const frame = figure.firstElementChild, image = frame.firstElementChild;
  function update() {
    const id = select.value, example = skinExample(id);
    figure.hidden = !example;
    if (!example) return;
    frame.className = "world-cover " + id;
    frame.dataset.cover = id;
    image.alt = example.label;
    image.src = sceneThumbnail(example.project, id);
    figure.lastElementChild.textContent = example.caption;
  }
  select.addEventListener("change", update);
  update();
}
