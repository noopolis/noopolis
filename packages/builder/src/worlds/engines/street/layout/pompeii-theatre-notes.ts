// The notes the viewer prints in the Large Theatre's open cutaway: every record that is a hypothesis, an inference or a
// gap, and one line for each entry of the venue schedule saying whether its hours are attested or inferred.
// Text comes from the records and the schedule, so the viewer cannot drift from the data.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { THEATRE_RECORDS, type Status, type TheatreRecord } from "./pompeii-theatre-records.ts";
import { LARGE_THEATRE, POMPEII_VENUE_DATA, entryLine, type VenueData, type VenueId } from "./pompeii-venue-schedule.ts";

const NOTED: readonly Status[] = ["hypothesis", "inferred", "not-modelled"];

/** The record notes, then a schedule line per Large Theatre entry. Each is a viewer label's text. */
export function theatreNotes(venue: VenueId = LARGE_THEATRE, data: VenueData = POMPEII_VENUE_DATA, records: readonly TheatreRecord[] = THEATRE_RECORDS): string[] {
  const noted = records.filter((r) => r.id !== "schedule" && NOTED.includes(r.status)).map((r) => r.label);
  const lines = data.schedule.filter((e) => e.venue === venue).map((e) => `Venue hours: ${entryLine(e)}`);
  return [...noted, ...lines];
}

/** The notes of a bath or a temple stand one above another over a point of its court: metres over the floor. */
export const noteHeightM = (i: number): number => 4 + i * 2.2;

/** Where a note stands: frame u and v behind the stage, and its height in metres. */
export interface NoteSpot { readonly su: number; readonly sv: number; readonly y: number }

/** Frame units between two note lines on the ground, and metres between two stacked above one another. */
const ROW = 1.2, LIFT = 2.4;
/** Half the width of a note, frame units: the longest note is about 55 characters, 15 units wide at the cutaway's zoom. */
export const NOTE_HALF = 7.5;
const BASE_Y = 1.8;

/** Places every note on open ground: the yard behind the stage, where no other building lies under the note. Notes take
 *  the nearest clear row below the last; when the yard is full the rest stack above the first row, over the theatre's own
 *  stage house. No note ever runs under a neighbour's roof. */
export function placeNotes(map: CityMap, b: MapBuilding, at: (su: number, sv: number) => readonly [number, number], count: number): NoteSpot[] {
  const ring = b.rings[0] ?? [], cx = ring.reduce((n, p) => n + p[0], 0) / Math.max(1, ring.length), cz = ring.reduce((n, p) => n + p[1], 0) / Math.max(1, ring.length);
  const near = (o: MapBuilding): boolean => (o.rings[0] ?? []).some((p) => Math.hypot(p[0] - cx, p[1] - cz) < 90);
  const others = map.buildings.filter((o) => o !== b && !o.hidden && !o.outline && o.partOf === undefined && near(o));
  const clear = (su: number, sv: number): boolean => {
    for (let du = -NOTE_HALF; du <= NOTE_HALF; du += 1) {
      const [x, z] = at(su + du, sv);
      if (others.some((o) => inFootprint([x, z], o.rings))) return false;
    }
    return true;
  };
  const spots: NoteSpot[] = [];
  let sv = -1;
  for (let i = 0; i < count; i++) {
    let found: [number, number] | undefined;
    for (let row = sv; row >= -10 && !found; row -= 0.2) {
      for (const su of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6]) if (clear(su, row)) { found = [su, row]; break; }
    }
    if (!found) break;
    spots.push({ su: found[0], sv: found[1], y: BASE_Y });
    sv = found[1] - ROW;
  }
  const first = spots[0] ?? { su: 0, sv: -1, y: BASE_Y };
  while (spots.length < count) spots.push({ su: first.su, sv: first.sv, y: BASE_Y + LIFT * (spots.length - spots.filter((s) => s.y === BASE_Y).length + 1) });
  return spots;
}
