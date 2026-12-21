// The parts of a day as people talk about them, with the minutes each spans. Seeded talk and posts are spread over
// them, so what someone writes or shows fits the hour.

export type DayPart = "morning" | "midday" | "afternoon" | "evening";
/** The parts in the order a day passes through them. */
export const DAY_PART_ORDER: readonly DayPart[] = ["morning", "midday", "afternoon", "evening"];
/** The minutes each part of the day spans, from and to. */
export const DAY_PARTS: Readonly<Record<DayPart, readonly [number, number]>> = {
  morning: [6 * 60 + 30, 11 * 60], midday: [11 * 60, 15 * 60], afternoon: [15 * 60, 19 * 60], evening: [19 * 60, 23 * 60 + 30],
};
