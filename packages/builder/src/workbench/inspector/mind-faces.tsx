// The faces of a person's inner parts inside their head: each Jungian archetype drawn as its own character (the
// Persona's mask, the Ego's glasses, the Shadow's hood, the Self's halo, the Anima's moon, the Animus's sun), any
// other part as its initial. The tones are the stylesheet's (`data-archetype`).
import * as React from "react";
import type { MindPart } from "@noopolis/model";

export type Archetype = "persona" | "ego" | "shadow" | "self" | "anima" | "animus" | "other";

const ARCHETYPES: readonly Archetype[] = ["persona", "ego", "shadow", "self", "anima", "animus"];

const ROLES: Record<Archetype, string> = {
  persona: "The mask shown to others",
  ego: "The everyday, practical self",
  shadow: "The hidden, denied side",
  self: "The whole person",
  anima: "The inner feminine",
  animus: "The inner masculine",
  other: "An inner part",
};

/** The archetype a part plays, by its id or name. */
export function archetypeOf(part: Pick<MindPart, "id" | "name">): Archetype {
  const words = (part.id + " " + part.name).toLowerCase().split(/[^a-z]+/);
  return ARCHETYPES.find((archetype) => words.includes(archetype)) ?? "other";
}

/** The part's role in one short line. */
export const roleOf = (part: Pick<MindPart, "id" | "name">): string => ROLES[archetypeOf(part)];

// Features drawn over the round face, per archetype, on a 48 by 48 box.
function features(archetype: Archetype, initial: string): React.JSX.Element {
  switch (archetype) {
    case "persona": return <>
      <path className="face-mask" d="M10 17c4-3 24-3 28 0c1 9-4 15-14 15S9 26 10 17z" />
      <path className="face-ink" d="M15 20c2-2 5-2 7 0c-2 2-5 2-7 0zM26 20c2-2 5-2 7 0c-2 2-5 2-7 0z" />
      <path className="face-line" d="M17 33c4 4 10 4 14 0" />
    </>;
    case "ego": return <>
      <circle className="face-line" cx="18" cy="22" r="4" /><circle className="face-line" cx="30" cy="22" r="4" />
      <path className="face-line" d="M22 22h4M19 33h10" />
    </>;
    case "shadow": return <>
      <path className="face-hood" d="M24 3C11 3 5 14 5 26c0 10 4 17 6 19h26c2-2 6-9 6-19C43 14 37 3 24 3zM24 12c-8 0-12 7-12 14s5 12 12 12 12-5 12-12-4-14-12-14z" />
      <circle className="face-glint" cx="19" cy="24" r="2" /><circle className="face-glint" cx="29" cy="24" r="2" />
    </>;
    case "self": return <>
      <circle className="face-halo" cx="24" cy="24" r="22" />
      <path className="face-line" d="M15 22c2 2 5 2 7 0M26 22c2 2 5 2 7 0M19 31c3 2 7 2 10 0" />
    </>;
    case "anima": return <>
      <path className="face-hair" d="M8 28C6 12 14 4 24 4s18 8 16 24c-2-8-6-14-16-14S10 20 8 28z" />
      <path className="face-moon" d="M34 6a6 6 0 1 0 6 8a5 5 0 1 1-6-8z" />
      <path className="face-ink" d="M17 24a2 2 0 1 0 4 0a2 2 0 1 0-4 0M27 24a2 2 0 1 0 4 0a2 2 0 1 0-4 0" />
      <path className="face-line" d="M20 33c2 1.5 6 1.5 8 0" />
    </>;
    case "animus": return <>
      <path className="face-hair" d="M8 18l4-10 5 5 7-8 7 8 5-5 4 10C34 14 14 14 8 18z" />
      <path className="face-line" d="M15 20l6 1M33 20l-6 1M19 32h10" />
      <path className="face-ink" d="M17 24a2 2 0 1 0 4 0a2 2 0 1 0-4 0M27 24a2 2 0 1 0 4 0a2 2 0 1 0-4 0" />
    </>;
    default: return <text className="face-initial" x="24" y="30" textAnchor="middle">{initial}</text>;
  }
}

/** A part's face; `size` in pixels. */
export function PartFace({ part, size = 40 }: { part: Pick<MindPart, "id" | "name">; size?: number }): React.JSX.Element {
  const archetype = archetypeOf(part);
  return (
    <svg className="part-face" data-archetype={archetype} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle className="face-skin" cx="24" cy="24" r="20" />
      {features(archetype, part.name.slice(0, 1).toUpperCase())}
    </svg>
  );
}
