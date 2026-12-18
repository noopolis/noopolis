// Riding the city's lines in a mind run (TOOLS_DESIGN.md section 4). Simfile boards and lets riders off through its
// generic board and leave acts; this file is what a mind sees of that: the lines that board where it stands, the
// vehicle it rides as a room (every bus and train carries the boardable-vehicle bundle), and the stop it stands at.

/** A rider's ride on the last frame: its line, its vehicle, the stop it boarded at and the one the vehicle stands at. */
export interface Riding { line: string; vehicle?: string; board?: string | undefined; stop?: string | undefined; stage?: string | undefined }

/** The lines that board at each place, and every line's stop names (from the compiled world). */
export interface Transit { lines: Record<string, { line: string; name: string }[]>; stops: Record<string, Record<string, string>> }

export const NO_TRANSIT: Transit = { lines: {}, stops: {} };

/** Aboard and riding, past the walk to the stop and the wait for the vehicle. */
export const aboard = (riding: Riding | undefined): riding is Riding & { vehicle: string } => riding?.stage === "riding" && !!riding.vehicle;

/** The stop a rider may get off at now: one its vehicle stands at, other than the stop it boarded at. */
export const leavableStop = (riding: Riding | undefined): string | undefined =>
  riding && aboard(riding) && riding.stop && riding.stop !== riding.board ? riding.stop : undefined;

export const lineNameOf = (transit: Transit, line: string): string =>
  Object.values(transit.lines).flat().find((entry) => entry.line === line)?.name ?? line;

export const stopNameOf = (transit: Transit, line: string, stop: string): string => transit.stops[line]?.[stop] ?? stop;

/** The vehicle a rider is in, as a place id. */
export const vehicleId = (riding: Riding & { vehicle: string }): string => "vehicle:" + riding.vehicle;
