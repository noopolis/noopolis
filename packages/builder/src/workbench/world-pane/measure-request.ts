/** The event panels use to open Measure at a specific view. */
export const OPEN_MEASURE_EVENT = "noopolis:open-measure";
export type MeasureRequest = { view: "library" | "readings"; nonce: number };
