// Portrait markup for string-built overlays: a robot face canvas (painted by drawRobotAvatars) or a photo tile.
import { initials, portraitOf, tone, type Person, type Society } from "@noopolis/model";
import { esc as e, robotFaces } from "../../../ui/index.ts";

export function portraitTile(i: number, name: string): string {
  if (!Number.isInteger(i) || i < 0 || i > 8)
    return `<span aria-hidden="true" class="portrait initials">${e(initials(name))}</span>`;
  return `<span aria-hidden="true" class="portrait photo" style="--px:${(i % 3) * 50}%;--py:${Math.floor(i / 3) * 50}%"></span>`;
}
export function actorPortrait(p: Pick<Person, "id" | "name" | "portrait">): string {
  return robotFaces
    ? `<canvas class="portrait robot-portrait" data-robot="${e(p.id)}" aria-hidden="true"></canvas>`
    : portraitTile(portraitOf(p), p.name);
}
export const avatar = (s: Society, p: Person): string => `<span class="avatar ${tone(s, p)}">${actorPortrait(p)}</span>`;
