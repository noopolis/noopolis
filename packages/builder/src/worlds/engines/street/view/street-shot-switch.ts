// The camera switch in the map dock: one button per shot while there is a subject to shoot, the chosen one named.
// "C" cycles forward and Shift+C back; the view decides what a choice does (street-camera-modes.ts).
import { drawIcons } from "@noopolis/ui";
import { iconNode } from "../../../shared/view/index.ts";
import { editable } from "./first-person-input.ts";
import { FOLLOW_SHOTS, SHOT_NAMES, type ShotMode } from "../layout/street-shot.ts";

type CameraButton = Exclude<ShotMode, "eyes" | "walk">;
const ICONS: Readonly<Record<CameraButton, string>> = { sky: "map", shoulder: "person", street: "footsteps", closeup: "eye", platform: "train" };
const HINTS: Readonly<Record<CameraButton, string>> = {
  sky: "From above, the whole street around them",
  shoulder: "Over the shoulder, behind and above them as they walk",
  street: "At eye height, looking along the street",
  closeup: "Face and hands, while they talk or work",
  platform: "A camera standing on the platform",
};

export interface ShotSwitch { show(modes: readonly ShotMode[] | null, current: ShotMode): void }

export function shotSwitch(pane: HTMLElement, choose: (mode: ShotMode) => void, cycle: (back: boolean) => void,
  signal: AbortSignal, toggle: (free: boolean) => void): ShotSwitch {
  const dock = pane.closest(".map-stage")?.querySelector(".map-dock") ?? pane;
  const row = document.createElement("div");
  row.className = "map-dock-shots";
  row.setAttribute("role", "radiogroup");
  row.setAttribute("aria-label", "Camera");
  row.hidden = true;
  const buttons = new Map<ShotMode, HTMLButtonElement>();
  for (const mode of [...FOLLOW_SHOTS, "platform"] as const) {
    const button = document.createElement("button"), label = document.createElement("span");
    button.type = "button";
    button.dataset["shot"] = mode;
    button.setAttribute("role", "radio");
    button.setAttribute("aria-label", SHOT_NAMES[mode]);
    button.title = SHOT_NAMES[mode] + ": " + HINTS[mode] + " (C)";
    label.textContent = SHOT_NAMES[mode];
    button.append(iconNode(ICONS[mode]), label);
    button.addEventListener("click", () => choose(mode), { signal });
    buttons.set(mode, button);
    row.append(button);
  }
  const camera = dock.querySelector(".map-dock-camera");
  const first = document.createElement("button"), name = document.createElement("span");
  first.type = "button";
  first.className = "first-person";
  first.setAttribute("aria-keyshortcuts", "F Shift+F");
  first.append(iconNode("footsteps"), name);
  first.addEventListener("click", e => toggle(e.shiftKey), { signal });
  camera?.append(first);
  drawIcons(first);
  if (camera) camera.after(row);
  else dock.append(row);
  drawIcons(row);
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || editable(e.target) || e.defaultPrevented || !pane.isConnected) return;
    if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      if (!e.repeat) toggle(e.shiftKey);
      return;
    }
    if (row.hidden || e.key.toLowerCase() !== "c") return;
    e.preventDefault();
    cycle(e.shiftKey);
  }, { signal });
  signal.addEventListener("abort", () => { row.remove(); first.remove(); }, { once: true });
  return {
    show(modes, current) {
      const active = current === "eyes" || current === "walk";
      first.setAttribute("aria-pressed", String(active));
      first.setAttribute("aria-label", active ? "Leave first person (" + SHOT_NAMES[current] + ")" : "First person");
      first.title = active ? "Back to sky (F or Esc)" : "First person (F) · See through a selected person’s eyes or walk here · Shift+F always walks";
      name.textContent = active ? SHOT_NAMES[current] + " · Esc" : "FPV";
      row.hidden = !modes || active;
      pane.dataset["cameraShot"] = current;
      for (const [mode, button] of buttons) {
        button.hidden = !modes?.includes(mode);
        const on = mode === current;
        button.setAttribute("aria-checked", String(on));
        button.tabIndex = on ? 0 : -1;
      }
    },
  };
}
