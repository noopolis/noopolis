// The camera switch in the map dock: one button per shot while there is a subject to shoot, the chosen one named.
// "C" cycles forward and Shift+C back; the view decides what a choice does (street-camera-modes.ts).
import { drawIcons } from "@noopolis/ui";
import { iconNode } from "../../../shared/view/index.ts";
import { FOLLOW_SHOTS, SHOT_NAMES, type ShotMode } from "../layout/street-shot.ts";

const ICONS: Readonly<Record<ShotMode, string>> = { sky: "map", shoulder: "person", street: "footsteps", closeup: "eye", platform: "train" };
const HINTS: Readonly<Record<ShotMode, string>> = {
  sky: "From above, the whole street around them",
  shoulder: "Over the shoulder, behind and above them as they walk",
  street: "At eye height, looking along the street",
  closeup: "Face and hands, while they talk or work",
  platform: "A camera standing on the platform",
};

export interface ShotSwitch { show(modes: readonly ShotMode[] | null, current: ShotMode): void }

export function shotSwitch(pane: HTMLElement, choose: (mode: ShotMode) => void, cycle: (back: boolean) => void,
  signal: AbortSignal): ShotSwitch {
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
  if (camera) camera.after(row);
  else dock.append(row);
  drawIcons(row);
  const editable = (target: EventTarget | null): boolean =>
    target instanceof Element && !!target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], dialog");
  window.addEventListener("keydown", (e) => {
    if (row.hidden || e.key.toLowerCase() !== "c" || e.metaKey || e.ctrlKey || e.altKey || editable(e.target) || !pane.isConnected) return;
    e.preventDefault();
    cycle(e.shiftKey);
  }, { signal });
  signal.addEventListener("abort", () => row.remove(), { once: true });
  return {
    show(modes, current) {
      row.hidden = !modes;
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
