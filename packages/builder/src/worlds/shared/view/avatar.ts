// A person's portrait inside a world: a robot face canvas (painted by drawRobotAvatars) or a photo tile.
import { initials, portraitOf, robotFacesIn, tone, type Person, type Society } from "@noopolis/model";
import { robotFaces } from "@noopolis/ui";

export type Portrait =
  | { kind: "robot"; id: string }
  | { kind: "photo"; x: number; y: number }
  | { kind: "initials"; text: string };

// The same portrait for a person whatever their name, role or group: it follows their id.
// A simulation's people have faces of their own; an organization's agents are robots unless ?faces=portraits.
export function portraitOfPerson(p: Pick<Person, "id" | "name" | "portrait">, robot = robotFaces): Portrait {
  if (robot) return { kind: "robot", id: p.id };
  const i = portraitOf(p);
  if (!Number.isInteger(i) || i < 0 || i > 8) return { kind: "initials", text: initials(p.name) };
  return { kind: "photo", x: (i % 3) * 50, y: Math.floor(i / 3) * 50 };
}

// <span class="avatar {tone}"> holding the portrait.
export function avatarElement(s: Society, p: Person): HTMLSpanElement {
  const avatar = document.createElement("span"), portrait = portraitOfPerson(p, robotFacesIn(s, robotFaces));
  avatar.className = "avatar " + tone(s, p);
  let face: HTMLElement;
  if (portrait.kind === "robot") {
    face = document.createElement("canvas");
    face.className = "portrait robot-portrait";
    face.dataset.robot = portrait.id;
  } else {
    face = document.createElement("span");
    face.className = "portrait " + portrait.kind;
    if (portrait.kind === "photo") face.style.cssText = `--px:${portrait.x}%;--py:${portrait.y}%`;
    else face.textContent = portrait.text;
  }
  face.setAttribute("aria-hidden", "true");
  avatar.append(face);
  return avatar;
}
