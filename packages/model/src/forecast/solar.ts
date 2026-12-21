// Sunrise and sunset in UT minutes (NOAA's simplified solar position). Used for real station days; a run reads dusk
// from its own daylight instead.

const RAD = Math.PI / 180;

/** Sunrise and sunset in UT minutes of the day at a latitude and longitude, or null in polar day or night. */
export function sunTimes(day: number, latitude: number, longitude: number): { rise: number; set: number } | null {
  const date = new Date(day * 86_400_000);
  const start = Date.UTC(date.getUTCFullYear(), 0, 1) / 86_400_000;
  const gamma = (2 * Math.PI / 365) * (day - start);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma) - 0.006758 * Math.cos(2 * gamma)
    + 0.000907 * Math.sin(2 * gamma) - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const cos = Math.cos(90.833 * RAD) / (Math.cos(latitude * RAD) * Math.cos(decl)) - Math.tan(latitude * RAD) * Math.tan(decl);
  if (Math.abs(cos) > 1) return null;
  const ha = Math.acos(cos) / RAD;
  return { rise: 720 - 4 * (longitude + ha) - eqTime, set: 720 - 4 * (longitude - ha) - eqTime };
}
