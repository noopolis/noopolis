import { iconPaths, type IconName } from "@noopolis/ui";

// The same outline as the workbench Icon. SVG inherits the colour without forcing a style read during mount.
export function iconNode(name: string): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const icon = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  icon.setAttribute("class", "icon");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.65");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");
  icon.setAttribute("aria-hidden", "true");
  if (Object.hasOwn(iconPaths, name)) path.setAttribute("d", iconPaths[name as IconName]);
  icon.append(path);
  return icon;
}
