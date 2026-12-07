// Dimensions of a street-level underground entrance stairwell, shared by the drawing (`drawStreetEntrance`) and the
// clearance solver (`settleStationEntrances`) so what is checked is what is drawn. Scene units.

/** Stairwell length along its stairs and width across them. */
export const ENTRANCE_LEN = 3.2;
export const ENTRANCE_WID = 1.65;
/** The step-free lift pavilion of a wheelchair entrance: `along` the stairs from the centre, `offset` beyond the stairwell's side rail, and its square `size`. */
export const ENTRANCE_PAVILION = { along: 0.25, offset: 1.12, size: 1.28 } as const;
