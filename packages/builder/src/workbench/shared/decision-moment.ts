// A saved What changed? moment in the page address: whose evidence, which view and the last tick it holds. The page
// reads it on open to select the person, and the person sheet to open their evidence at that tick.

export type MomentView = "observer" | "own";

/** A saved moment: whose evidence, which view, and the last tick it holds. */
export interface SavedMoment { person: string; view: MomentView; tick: number }

const MOMENT_PARAM = "moment";

/** The address that reopens a saved moment, written as `moment=<person>~<view>~<tick>`. */
export function momentUrl(moment: SavedMoment, from: string): string {
  const url = new URL(from);
  url.searchParams.set(MOMENT_PARAM, [moment.person, moment.view, moment.tick].join("~"));
  return url.href;
}

/** The saved moment an address names, or null. */
export function readMoment(href: string): SavedMoment | null {
  const raw = new URL(href).searchParams.get(MOMENT_PARAM);
  const [person, view, tick] = raw?.split("~") ?? [];
  const at = Number(tick);
  if (!person || (view !== "observer" && view !== "own") || !Number.isSafeInteger(at) || at < 0) return null;
  return { person, view, tick: at };
}
