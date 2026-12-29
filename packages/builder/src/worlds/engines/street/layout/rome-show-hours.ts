// The day of the games in the Colosseum: when the house fills and when it empties. No source gives a clock time. The
// arena was busy from first light and shows were held by day (Suetonius, Claudius 34; Seneca, Letters 7), so the hours
// are inferred: the seats fill in the morning, and the last people leave before the earliest sunset of the year (16:39).
export const ROME_SHOW = { open: 7 * 60, full: 8 * 60 + 45, leave: 15 * 60 + 15, end: 16 * 60 + 15 } as const;

/** Is spectator `index` in the house at this minute of the day? Each comes and goes at a time of their own. */
export function atTheShow(index: number, minute: number): boolean {
  const { open, full, leave, end } = ROME_SHOW, turn = (index * 0.618034) % 1, now = ((minute % 1440) + 1440) % 1440;
  return now >= open + turn * (full - open) && now < leave + turn * (end - leave);
}

/** While the house is full, visitors of the square beside it have places there too; at other hours they stay in the square. */
export const showIsOn = (minute: number): boolean => minute % 1440 >= ROME_SHOW.full && minute % 1440 < ROME_SHOW.leave;
