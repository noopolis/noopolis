// The notes the viewer prints in the Large Theatre's open cutaway: every record that is a hypothesis, an inference or a
// gap, and one line for each entry of the venue schedule saying whether its hours are attested or inferred.
// Text comes from the records and the schedule, so the viewer cannot drift from the data.
import { THEATRE_RECORDS, type Status } from "./pompeii-theatre-records.ts";
import { VENUE_SCHEDULE, entryLine } from "./pompeii-venue-schedule.ts";

const NOTED: readonly Status[] = ["hypothesis", "inferred", "not-modelled"];

/** The record notes, then a schedule line per Large Theatre entry. Each is a viewer label's text. */
export function theatreNotes(): string[] {
  const records = THEATRE_RECORDS.filter((r) => r.id !== "schedule" && NOTED.includes(r.status)).map((r) => r.label);
  const lines = VENUE_SCHEDULE.filter((e) => e.venue === "large-theatre").map((e) => `Venue hours: ${entryLine(e)}`);
  return [...records, ...lines];
}
