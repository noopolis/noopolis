// Who is talking now, marked in the world: the speaker's name lights up in their colour with a small sound wave, and the
// names of the people in view who are not speaking step back while someone talks. While a place's chat window is open
// (no bubbles), a speaker whose name does not show (names off, or no room for it) gets a pulsing dot over the head.
import { personColor, type Society } from "@noopolis/model";
import { normalizeGroupColor, type SceneCamera } from "../layout/index.ts";
import type { AgentPoseOf, LabelInside } from "./city-labels.ts";

// The name tags of people, in and out of doors (city-labels.ts, city-name-tags.ts).
const NAMES = ".city-resident[data-orbit-id]";
// Robot head top, in body heights (robot-body-head.ts), and the dot's gap above it in pixels.
const HEAD_TOP = 1.18, DOT_GAP_PX = 8;

/** The colour a person is marked in: their first group's, as their face shows in the chat and their walker on the map. */
export function speakerTone(society: Society, id: string): string {
  const person = society.people.find((p) => p.id === id);
  return "var(--group-" + normalizeGroupColor(person ? personColor(society, person) : undefined) + ")";
}

/** Lights up the names of `talking` and dims every other name in `roots` while anyone talks; returns who has a name
 * showing that carries the mark. */
export function markTalkers(roots: readonly HTMLElement[], talking: ReadonlySet<string>, toneOf: (id: string) => string): Set<string> {
  const named = new Set<string>();
  for (const root of roots) {
    for (const el of root.querySelectorAll<HTMLElement>(NAMES)) {
      const id = el.dataset["orbitId"] ?? "";
      const speaking = talking.has(id), quiet = talking.size > 0 && !speaking;
      if (el.classList.contains("is-speaking") !== speaking) {
        el.classList.toggle("is-speaking", speaking);
        if (speaking) el.style.setProperty("--speaker", toneOf(id));
      }
      if (el.classList.contains("is-quiet") !== quiet) el.classList.toggle("is-quiet", quiet);
      if (speaking && !el.hidden) named.add(id);
    }
  }
  return named;
}

/** Draws a pulsing dot over the head of each of `ids` in view each frame, and none over anyone else. */
export function talkDots(layer: HTMLElement, society: Society, agentPose?: AgentPoseOf):
  (camera: SceneCamera, inside: LabelInside | null | undefined, ids: ReadonlySet<string>) => void {
  const dots = new Map<string, HTMLSpanElement>();
  return (camera, inside, ids) => {
    const shown = new Set<string>();
    for (const id of ids) {
      const pose = agentPose?.(id);
      if (!pose?.at || pose.offstage) continue;
      if (pose.inside && !(inside && pose.inside.id === inside.id && pose.inside.floor === inside.index)) continue;
      const [x = 0, y = 0, z = 0] = pose.at;
      const top = camera.project([x, y + HEAD_TOP * (pose.scale ?? 1), z]);
      if (top.x < 0 || top.y < 0 || top.x > camera.w || top.y > camera.h) continue;
      let dot = dots.get(id);
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "city-talk-dot";
        dot.dataset["talkAgent"] = id;
        dot.setAttribute("aria-hidden", "true");
        dot.style.setProperty("--speaker", speakerTone(society, id));
        dots.set(id, dot);
        layer.append(dot);
      }
      dot.style.transform = `translate3d(${Math.round(top.x)}px,${Math.round(top.y - DOT_GAP_PX)}px,0)`;
      shown.add(id);
    }
    for (const [id, dot] of dots) if (!shown.has(id)) { dot.remove(); dots.delete(id); }
    layer.hidden = !dots.size;
  };
}
