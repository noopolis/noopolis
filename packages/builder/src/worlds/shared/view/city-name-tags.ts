// The names over the people of a street world out of doors: walking, riding and on four legs. Each stands centred a
// fixed gap above the head as drawn this frame (three/body-crown.ts), so it follows the body without lag; it shows
// only while the body is near enough to read (or chosen or followed), and never while names are switched off.
import type { Person, Society } from "@noopolis/model";
import type { SceneCamera } from "../layout/index.ts";
import type { AgentPoseOf, CityLabelUi, CrownOf } from "./city-labels.ts";
import { namesShown } from "./names-shown.ts";
import { tagOrder } from "./person-tags.ts";
import { measureLabels, placeLabel, type Occupied } from "./scene-labels.ts";

// A body shorter than this on screen is too far to name: its detailed model is not drawn yet either.
export const NAME_MIN_PX = 24;
// The most names out of doors at once, the chosen and followed first, then the nearest the middle of the view.
const MAX_NAMES = 24;

interface Shown { person: Person; x: number; y: number; priority: number; id: string; centre: number }

function nameTag(person: Person): HTMLButtonElement {
  const el = document.createElement("button"), name = document.createElement("b");
  el.type = "button";
  el.className = "city-resident city-street-name";
  el.hidden = true;
  el.dataset["orbitId"] = person.id;
  el.setAttribute("aria-label", "Inspect " + person.name);
  name.textContent = person.name;
  el.append(name);
  // The role beside the name, as V33's person pins read ("Anneke · Nurse").
  if (person.role) {
    const role = document.createElement("small");
    role.textContent = person.role;
    el.append(role);
  }
  return el;
}

export function cityNameTags(layer: HTMLElement, society: Society, ui: CityLabelUi, agentPose?: AgentPoseOf, crownOf?: CrownOf):
  (camera: SceneCamera, reserved: readonly Occupied[]) => Occupied[] {
  const pool = new Map<string, HTMLButtonElement>(), pane = layer.closest<HTMLElement>(".orbit-pane");
  const tagOf = (person: Person): HTMLButtonElement => {
    let el = pool.get(person.id);
    if (!el) {
      pool.set(person.id, el = nameTag(person));
      layer.append(el);
    }
    return el;
  };
  return (camera, reserved) => {
    const taken = [...reserved];
    const shown: Shown[] = [];
    if (namesShown() && crownOf && agentPose) {
      const following = pane?.dataset["following"] ?? null;
      for (const person of society.people) {
        const pose = agentPose(person.id);
        if (!pose?.at || pose.offstage || pose.inside) continue;
        const crown = crownOf(person.id);
        if (!crown) continue;
        const top = camera.project(crown), foot = camera.project(pose.at);
        const focused = person.id === following || person.id === ui.selected;
        if (!focused && Math.hypot(top.x - foot.x, top.y - foot.y) < NAME_MIN_PX) continue;
        if (top.x < 2 || top.y < 2 || top.x > camera.w - 2 || top.y > camera.h - 2) continue;
        shown.push({ person, x: top.x, y: top.y, id: person.id, priority: focused ? 2 : 0,
          centre: Math.hypot(top.x - camera.w / 2, top.y - camera.h / 2) });
      }
      shown.sort((a, b) => b.priority - a.priority || a.centre - b.centre);
      shown.length = Math.min(shown.length, MAX_NAMES);
      shown.sort(tagOrder);
    }
    const named = new Set(shown.map((s) => s.id));
    for (const [id, el] of pool) if (!named.has(id) && !el.hidden) el.hidden = true;
    const els = shown.map((s) => tagOf(s.person));
    measureLabels(els, camera);
    shown.forEach((s, i) => {
      const el = els[i];
      if (!el) return;
      el.classList.toggle("chosen", s.priority > 0);
      placeLabel(el, s, camera, taken, { person: true, head: true });
    });
    const count = String(els.filter((el) => !el.hidden).length);
    if (pane && pane.dataset["streetNames"] !== count) pane.dataset["streetNames"] = count;
    return taken;
  };
}
