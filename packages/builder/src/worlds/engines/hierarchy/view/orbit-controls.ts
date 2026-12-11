// The DOM over the hierarchy canvas: one button per node (its portrait and caption) and the group path.
import { isPerson, jobOf, tone, type OrbitNode, type OrbitScope, type Society } from "@noopolis/model";
import { avatarElement } from "../../../shared/view/index.ts";

const element = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};

export function nodeControl(s: Society, n: OrbitNode, owner: boolean): HTMLButtonElement {
  const node = n.node, person = n.type === "person" && "teamIds" in node && isPerson(node) ? node : null;
  const info = person ? jobOf(s, person) || "Member" : n.count + (n.count === 1 ? " member" : " members");
  const shade = "color" in node && typeof node.color === "string" && node.color || (person ? tone(s, person) : "ink");
  const verb = person || owner || (!n.count && !s.teams.some((t) => t.parentId === n.id)) ? "Inspect " : "Open ";
  const button = element("button", "orbit-hit " + shade + (person ? " is-person" : ""));
  button.type = "button";
  button.dataset.orbitId = n.id;
  button.dataset.landmark = n.type;
  button.setAttribute("aria-label", verb + node.name);
  button.title = node.name + " · " + info;
  if (person) button.append(avatarElement(s, person));
  const caption = element("span", "orbit-caption");
  caption.append(element("b", undefined, node.name), element("small", undefined, info));
  button.append(caption);
  return button;
}

export function pathControls(scene: OrbitScope): Node[] {
  const trail: { id?: string; name: string }[] = scene.membersOnly ? [...scene.trail, { name: "Direct members" }] : scene.trail;
  return trail.flatMap((n, i) => {
    let part: HTMLElement;
    if (i === trail.length - 1) {
      part = element("span", undefined, n.name);
      part.setAttribute("aria-current", "page");
    } else {
      part = element("button", undefined, n.name);
      part.setAttribute("type", "button");
      part.dataset.orbitPath = n.id ?? "";
    }
    if (!i) return [part];
    const icon = element("canvas", "icon");
    icon.dataset.icon = "right";
    icon.setAttribute("aria-hidden", "true");
    return [icon, part];
  });
}
