// What stands before cafés, restaurants and bars among a survey tile's objects, as the bake packs it into their detail
// (scripts/city-map-bake-pavement-life.ts): tables with chairs, menu boards and awnings.

const LOOKS = 8;
/** A table's or a board's detail: its look and the minute after midnight at which its place closes, 0 where the map does not say. */
export const packSeats = (look: number, closes: number): number => look % LOOKS + LOOKS * closes;
export const unpackSeats = (detail: number): { look: number; closes: number } => ({ look: detail % LOOKS, closes: Math.floor(detail / LOOKS) });

/** An awning: its cloth (AWNING_CLOTHS), stripes, and its width and its height over the pavement in metres. */
export interface Awning { cloth: number; striped: boolean; wide: number; high: number }
/** How far an awning reaches over the pavement, in metres. */
export const AWNING_REACH = 1.75;
const TONES = 10, WIDTHS = 10_000;
export const packAwning = ({ cloth, striped, wide, high }: Awning): number => cloth * 2 + (striped ? 1 : 0) + TONES * (Math.round(wide * 100) + WIDTHS * Math.round(high * 100));
export function unpackAwning(detail: number): Awning {
  const sizes = Math.floor(detail / TONES), tone = detail % TONES;
  return { cloth: Math.floor(tone / 2), striped: tone % 2 === 1, wide: sizes % WIDTHS / 100, high: Math.floor(sizes / WIDTHS) / 100 };
}
