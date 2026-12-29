// The form of a place of Imperial Rome and the short hands its lists are written with.
import { minuteOf, type PlaceAffordance } from "@noopolis/model";

export interface RomePlace {
  id: string;
  name: string;
  district: string;
  use: string;
  outdoor?: true;
  description: string;
  affordances: PlaceAffordance[];
}

const hours = (open: string, close: string): [number, number] => [minuteOf(open), minuteOf(close)];
export type Hours = readonly [string, string];
export const offer = (kind: string, satisfies: string[], [open, close]: Hours, apparatus?: string): PlaceAffordance =>
  ({ kind, satisfies, hours: hours(open, close), ...(apparatus && { apparatus }) });
export const work = (open: Hours, apparatus: string): PlaceAffordance => offer("work", ["work"], open, apparatus);
