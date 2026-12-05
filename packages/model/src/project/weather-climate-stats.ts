// Climate statistics of a simulated weather run, computed the way the KNMI daily series are summarised, so a run
// can be compared with the observed normals: a rain day has at least 0.1 mm, a fog day has visibility under 1 km
// at some time (fog level above one half), wind sectors count each day's vector-mean direction.

const monthStarts = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
export const monthOfDay = (day: number): number => {
  const d = ((Math.floor(day) % 365) + 365) % 365;
  return monthStarts.findIndex((start, i) => d >= start && d < (monthStarts[i + 1] ?? 366));
};

export interface MonthlyClimate {
  temperature: number[]; range: number[]; rainDays: number[]; total: number[]; rainHours: number[];
  fogDays: number[]; wind: number[]; humidity: number[];
  // Share of days whose vector-mean wind comes from N, NE, E, SE, S, SW, W, NW.
  sectors: number[];
  days: number;
}

interface Day { precip: number; hours: number; max: number; min: number; sum: number; fog: boolean; wind: number; humid: number; x: number; z: number; count: number }

export function climateRecorder(tickSeconds: number, startDay: number) {
  const h = tickSeconds / 3600, perDay = Math.round(86400 / tickSeconds);
  const days: { month: number; day: Day }[] = [];
  let current: Day | undefined, tick = 0;
  const fresh = (): Day => ({ precip: 0, hours: 0, max: -Infinity, min: Infinity, sum: 0, fog: false, wind: 0, humid: 0, x: 0, z: 0, count: 0 });
  return {
    // One tick's variables: temperature, weather_precip, weather_fog, weather_speed, weather_direction, weather_humidity.
    record(variables: Record<string, number>): void {
      if (tick % perDay === 0) {
        current = fresh();
        days.push({ month: monthOfDay(startDay + tick / perDay), day: current });
      }
      tick++;
      const d = current ?? fresh(), precip = variables.weather_precip ?? 0, temperature = variables.temperature ?? 0;
      d.precip += precip * h; if (precip >= 0.1) d.hours += h;
      d.max = Math.max(d.max, temperature); d.min = Math.min(d.min, temperature); d.sum += temperature;
      d.fog ||= (variables.weather_fog ?? 0) > 0.5;
      const speed = variables.weather_speed ?? 0, angle = (variables.weather_direction ?? 0) * Math.PI / 180;
      d.wind += speed; d.humid += variables.weather_humidity ?? 0; d.x += speed * Math.sin(angle); d.z += speed * Math.cos(angle); d.count++;
    },
    summary(): MonthlyClimate {
      const complete = days.filter(({ day }) => day.count === perDay);
      const out: MonthlyClimate = { temperature: [], range: [], rainDays: [], total: [], rainHours: [], fogDays: [], wind: [], humidity: [], sectors: new Array<number>(8).fill(0), days: complete.length };
      for (let m = 0; m < 12; m++) {
        const month = complete.filter(entry => entry.month === m).map(entry => entry.day);
        const years = month.length / ((monthStarts[m + 1] ?? 365) - (monthStarts[m] ?? 0)) || 1;
        const mean = (f: (d: Day) => number): number => month.reduce((s, d) => s + f(d), 0) / (month.length || 1);
        out.temperature.push(mean(d => d.sum / d.count)); out.range.push(mean(d => d.max - d.min));
        out.rainDays.push(month.filter(d => d.precip >= 0.1).length / years);
        out.total.push(month.reduce((s, d) => s + d.precip, 0) / years);
        out.rainHours.push(month.reduce((s, d) => s + d.hours, 0) / years);
        out.fogDays.push(month.filter(d => d.fog).length / years);
        out.wind.push(mean(d => d.wind / d.count)); out.humidity.push(mean(d => d.humid / d.count));
      }
      for (const { day } of complete) {
        // The wind blows toward the recorded direction; it comes from the opposite one.
        const from = (Math.atan2(-day.x, -day.z) * 180 / Math.PI + 360) % 360;
        out.sectors[Math.floor(((from + 22.5) % 360) / 45)] = (out.sectors[Math.floor(((from + 22.5) % 360) / 45)] ?? 0) + 1 / complete.length;
      }
      return out;
    },
  };
}
