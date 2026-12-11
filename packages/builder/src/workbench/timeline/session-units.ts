// Plain units for the session settings: days instead of ticks, minutes instead of ticks, a month and day instead
// of a day number. Technical details (Settings > General) show the raw tick fields instead.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const monthNames: readonly string[] = MONTHS;

/** Days in a month of a common year (0 is January). */
export const daysInMonth = (month: number): number => MONTH_DAYS[month] ?? 31;

/** A day of the year (0 is 1 January) as a month and a day of the month. */
export function monthDay(dayOfYear: number): { month: number; day: number } {
  let rest = Math.max(0, Math.min(364, Math.round(dayOfYear)));
  for (let month = 0; month < 12; month++) {
    const days = daysInMonth(month);
    if (rest < days) return { month, day: rest + 1 };
    rest -= days;
  }
  return { month: 11, day: 31 };
}

/** The day of the year (0 is 1 January) of a month and day of the month. */
export function dayOfYear(month: number, day: number): number {
  let total = 0;
  for (let m = 0; m < month; m++) total += daysInMonth(m);
  return total + Math.max(1, Math.min(daysInMonth(month), day)) - 1;
}

/** A tick count shown in `unit` minutes each, rounded to one decimal. */
export const ticksShown = (ticks: number, unit: number): number => Math.round(ticks * unit * 10) / 10;

/** The tick count a shown value stands for: the original when it was left as shown, else at least one. */
export function ticksFrom(value: string, original: number | undefined, unit: number): number {
  const shown = Number(value);
  if (original !== undefined && shown === ticksShown(original, unit)) return original;
  return Math.max(1, Math.round(shown / unit));
}
