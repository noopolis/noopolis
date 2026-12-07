// Clock and sky captions the live dock and the agent stream both read.
import type { LiveWeather } from "../../simulation/live/index.ts";

export const weatherText = (w: LiveWeather, phase: string | undefined): string => w.rain >= .35 ? "Rain" : w.rain >= .05 ? "Drizzle" : w.wind > .6 ? "Windy"
  : w.cloud > .45 ? "Cloudy" : (phase === "night" || w.sun < .4) ? "Clear" : "Sunny";

export const timeText = (localMinutes: number): string => {
  const minutes = Math.floor(localMinutes % 1440);
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, "0")).join(":");
};
