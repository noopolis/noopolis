// The small acts inside a longer one that a body shows, by the words the person's own record tells them in, and how many
// seconds each lasts (aside-pose.ts moves the body). Looks only.
export const ASIDES = {
  page: { says: /^turn a page/, lasts: 1.8 },
  glance: { says: /^glance at/, lasts: 2.4 },
  yawn: { says: /^yawn/, lasts: 3.6 },
  face: { says: /^(?:rub the eyes|scratch the head)/, lasts: 2.8 },
  mouth: { says: /^wipe the mouth/, lasts: 2 },
  around: { says: /^look around/, lasts: 4 },
  up: { says: /^(?:look (?:up|into|down the street)|stop|pause|start over)/, lasts: 3.4 },
  shift: { says: /^shift/, lasts: 2.6 },
  legs: { says: /^stretch the legs/, lasts: 4.5 },
  closer: { says: /^(?:lean forward|bend closer|look it over|read it over|lean on)/, lasts: 3.6 },
  back: { says: /^(?:lean back|straighten|roll the shoulders|breathe out|close the eyes|laugh)/, lasts: 3.6 },
  reach: { says: /^(?:reach for|put the|flex the fingers|wipe the hands|pick something up)/, lasts: 2.6 },
  stir: { says: /^(?:stir|lift the lid)/, lasts: 3 },
} as const;
export type Aside = keyof typeof ASIDES;
const KINDS = Object.keys(ASIDES) as Aside[];

/** Which move the words of a small act tell, or none that a body shows. */
export const asideOf = (says: string): Aside | undefined => KINDS.find((kind) => ASIDES[kind].says.test(says));
export const isAside = (act: string): act is Aside => Object.hasOwn(ASIDES, act);
