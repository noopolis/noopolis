// A run's clock in plain numbers: clock times as minutes after midnight and back, and the weekday of a run's day.
// Day 0 of a run is a Monday, as Simfile counts weekdays.
import { populationWeekdays, type PopulationWeekday } from "../population/schema.ts";

/** "22:00" as minutes after midnight. */
export const clockMinute = (time: string): number => {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

/** Minutes after midnight as a 24-hour clock time. */
export const clockTime = (minute: number): string => {
  const wrapped = ((Math.round(minute) % 1440) + 1440) % 1440;
  return String(Math.floor(wrapped / 60)).padStart(2, "0") + ":" + String(wrapped % 60).padStart(2, "0");
};

/** The weekday of a run's day: day 0 is a Monday. */
export const weekdayOf = (day: number): PopulationWeekday => populationWeekdays[((Math.floor(day) % 7) + 7) % 7] ?? "mon";
