// A canvas icon as an element, for overlays built from DOM nodes; drawIcons paints it once it is in the page.
export function iconNode(name: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "icon";
  canvas.dataset["icon"] = name;
  canvas.setAttribute("aria-hidden", "true");
  return canvas;
}
