// What the Feed's rule and meeting lines share: an agent as a frame shows it, the place it is in, and names joined as parts.
import type { FeedPart } from "../shared/index.ts";

export interface FrameAgent { id: string; place?: string | undefined }
export const placeOf = (agent: FrameAgent | undefined): string | undefined => agent?.place?.split("/")[0];

/** Names joined as parts: "Marco Bakker, Pieter de Vries and 3 others". */
export function joined(names: readonly FeedPart[], shown = 4): FeedPart[] {
  const out: FeedPart[] = [];
  const listed = names.slice(0, shown), rest = names.length - listed.length;
  listed.forEach((name, index) => {
    if (index) out.push(index === listed.length - 1 && !rest ? " and " : ", ");
    out.push(name);
  });
  if (rest) out.push(" and " + rest + " other" + (rest === 1 ? "" : "s"));
  return out;
}

