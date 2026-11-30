import { headRadii } from "../../../shared/canvas2d/robot-head-mesh.js";

// The face lights while the persona presides from its compartment behind it: that
// is when the mind's one public voice can speak. Consulting the council dims it.
export function mindVoice(space, b) {
  const lead = b.rooms.find((room) => room.face);
  const persona = lead?.people[0]?.id;
  if (!persona) return null;
  const [a, c] = headRadii(b);
  const glow = document.createElement("div");
  glow.className = "mind-voice";
  glow.setAttribute("aria-hidden", "true");
  space.append(glow);
  let presiding = true;
  return {
    update(frame) {
      const agent = frame?.agents?.find((each) => each.id === persona);
      presiding = !agent || agent.place === lead.groupId;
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
    dispose() { glow.remove(); },
    get speaking() { return presiding; },
  };
}
