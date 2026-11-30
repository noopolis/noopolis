import { avatar } from "../../../shared/canvas2d/avatar-markup.ts";
import { tone } from "@noopolis/model";
import { esc, iconMarkup as icon } from "../../../../ui/index.ts";

export function nodeControl(s, n, owner) {
  const person = n.type === "person";
  const info = person ? n.node.role || "Member" : n.count + (n.count === 1 ? " member" : " members");
  const verb = person || owner || (!n.count && !s.teams.some((t) => t.parentId === n.id)) ? "Inspect " : "Open ";
  return (
    '<button type="button" class="orbit-hit ' +
    tone(s, n.node) +
    (person ? " is-person" : "") +
    '" data-orbit-id="' +
    esc(n.id) +
    '" data-landmark="' +
    n.type +
    '" aria-label="' +
    esc(verb + n.node.name) +
    '" title="' +
    esc(n.node.name + " · " + info) +
    '">' +
    (person ? avatar(s, n.node) : "") +
    '<span class="orbit-caption"><b>' +
    esc(n.node.name) +
    "</b><small>" +
    esc(info) +
    "</small></span></button>"
  );
}

export function pathControls(scene) {
  const trail = scene.membersOnly ? [...scene.trail, { name: "Direct members" }] : scene.trail;
  return trail
    .map((n, i) =>
      i === trail.length - 1
        ? '<span aria-current="page">' + esc(n.name) + "</span>"
        : '<button type="button" data-orbit-path="' + esc(n.id) + '">' + esc(n.name) + "</button>",
    )
    .join(icon("right"));
}
