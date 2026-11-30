// The face lights while the persona presides from its compartment behind it: that is when the mind's one
// public voice can speak. Consulting the council dims it.
import type { BuildingLayout } from "../../../shared/layout/building-layout.ts";
import type { SceneCamera } from "../../../shared/layout/scene-camera.ts";
import type { LiveFrame } from "../../../contract/world-engine.ts";
import { headRadii } from "../../../shared/canvas2d/robot-head-mesh.js";

export interface MindVoice {
  update(frame: LiveFrame | null): void;
  place(camera: SceneCamera): void;
  dispose(): void;
}

const radii: (b: BuildingLayout) => readonly number[] = headRadii;

export function mindVoice(space: HTMLElement, b: BuildingLayout): MindVoice | null {
  const lead = b.rooms.find((room) => room.face), persona = lead?.people[0]?.id;
  if (!lead || !persona) return null;
  const [a = 0, c = 0] = radii(b);
  const glow = document.createElement("div");
  glow.className = "mind-voice";
  glow.setAttribute("aria-hidden", "true");
  space.append(glow);
  let presiding = true;
  return {
    update(frame) {
      const agents = Array.isArray(frame?.agents) ? frame.agents : [];
      const agent: unknown = agents.find((each: unknown) => typeof each === "object" && each !== null && "id" in each && each.id === persona);
      presiding = !agent || (typeof agent === "object" && agent !== null && "place" in agent && agent.place === lead.groupId);
      space.toggleAttribute("data-persona-speaking", presiding);
    },
    place(cam) {
      // Anchor the light on the visors and speaker grille at the front of the face.
      const eyes = cam.project([0, -2.6, c]), mouth = cam.project([0, -4.9, c]), side = cam.project([a * 0.6, -2.6, c]);
      const width = Math.abs(side.x - eyes.x) * 2.2, height = Math.max(8, (mouth.y - eyes.y) * 1.9);
      glow.style.cssText = "left:" + Math.round((eyes.x + mouth.x) / 2) + "px;top:" + Math.round((eyes.y + mouth.y) / 2) +
        "px;width:" + Math.round(width) + "px;height:" + Math.round(height) + "px";
      space.toggleAttribute("data-persona-speaking", presiding);
    },
    dispose() {
      glow.remove();
    },
  };
}
