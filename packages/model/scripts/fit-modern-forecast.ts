// Fits the modern forecast's coefficients on real KNMI Schiphol hourly records and checks both methods on later years.
//   node scripts/fit-modern-forecast.ts <folder with uurgeg_240_*.txt> [--write]
// Training: 2011 to 2022. Held out: 2023 onward. Negative control: the same model given another day's readings.
// --write saves src/forecast/modern-coefficients.json; without it the script only reports.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  amsterdamOffset, ancientForecast, BULLETIN_HOURS, byDay, dateOf, fitLogistic, hourlyOutcome, lastAt, methodSkill, modernFeatures,
  modernForecast, READINGS_MINUTE, sunriseReading, sunTimes, wetBetween, type ModernModel, readKnmiHourly,
} from "../src/forecast/index.ts";

const [folder, flag] = process.argv.slice(2);
if (!folder) throw Error("Pass the folder holding KNMI uurgeg_240_*.txt files.");
const started = performance.now();
const files = readdirSync(folder).filter((f) => /^uurgeg_240_.*\.txt$/.test(f)).sort();
const text = files.map((f) => readFileSync(path.join(folder, f), "utf8")).join("\n");
const sha = createHash("sha256").update(text).digest("hex");
const days = byDay(readKnmiHourly(text));
const AMS = [52.37, 4.89] as const;
const yearOf = (day: number): number => Number(dateOf(day).slice(0, 4));
const doy = (day: number): number => day - Math.floor(Date.UTC(yearOf(day), 0, 1) / 86_400_000);

interface Row { day: number; x: number[]; wet: (boolean | null)[] }
const rows: Row[] = [];
for (const [day, list] of days) {
  const now = lastAt(list, READINGS_MINUTE), before = now && lastAt(list, now.minute - 180);
  const x = modernFeatures(now, before, doy(day));
  if (x) rows.push({ day, x, wet: hourlyOutcome(list).map((h) => h.wet) });
}
const train = rows.filter((r) => yearOf(r.day) <= 2022), test = rows.filter((r) => yearOf(r.day) >= 2023);
const weights = BULLETIN_HOURS.map((_, i) => {
  const usable = train.filter((r) => r.wet[i] !== null);
  return fitLogistic(usable.map((r) => r.x), usable.map((r) => (r.wet[i] ? 1 : 0)));
});
const climatology = BULLETIN_HOURS.map((_, i) => {
  const usable = train.filter((r) => r.wet[i] !== null);
  return usable.filter((r) => r.wet[i]).length / usable.length;
});
const model: ModernModel = {
  hours: [...BULLETIN_HOURS], weights: weights.map((w) => w.map((v) => Number(v.toFixed(6)))), climatology: climatology.map((c) => Number(c.toFixed(4))),
  fitted: `KNMI station 240 Schiphol hourly, ${dateOf(train[0]?.day ?? 0)} to ${dateOf(train.at(-1)?.day ?? 0)}, ${train.length} days, source sha256 ${sha.slice(0, 16)}`,
  evidence: { period: "", days: 0, brier: 0, climatologyBrier: 0, skill: 0, controlSkill: 0, ancient: { dry: { days: 0, rained: 0 }, possible: { days: 0, rained: 0 }, likely: { days: 0, rained: 0 } } },
};

function evaluate(set: Row[], shuffle: boolean): ReturnType<typeof methodSkill> {
  return methodSkill(set.flatMap((r, n) => {
    const list = days.get(r.day) ?? [];
    const source = shuffle ? days.get(set[(n * 7919 + 13) % set.length]?.day ?? r.day) ?? list : list;
    const sun = sunTimes(r.day, AMS[0], AMS[1]), offset = amsterdamOffset(r.day) * 60;
    if (!sun) return [];
    try {
      const modern = modernForecast(source, doy(r.day), model);
      const ancient = ancientForecast(sunriseReading(source, sun.rise + offset), lastAt(source, 12 * 60));
      const rained = wetBetween(list, 12 * 60, sun.set + offset);
      return rained === null ? [] : [{ modern, hours: r.wet.map((wet) => ({ wet })), ancient: ancient.call, rainedBeforeDusk: rained }];
    } catch { return []; }
  }), climatology);
}
const held = evaluate(test, false), control = evaluate(test, true), fit = evaluate(train, false);
const round = (v: number): number => Number(v.toFixed(4));
model.evidence = {
  period: `${dateOf(test[0]?.day ?? 0)} to ${dateOf(test.at(-1)?.day ?? 0)}`, days: held.days, brier: round(held.brier),
  climatologyBrier: round(held.climatologyBrier), skill: round(held.skill), controlSkill: round(control.skill), ancient: held.ancient,
};
const report = {
  source: { files, sha256: sha, readings: [...days.values()].reduce((s, d) => s + d.length, 0) },
  train: { days: train.length, brier: fit.brier, skill: fit.skill },
  heldOut: held, negativeControl: control, climatology, seconds: (performance.now() - started) / 1000,
};
console.log(JSON.stringify(report, null, 1));
if (flag === "--write") {
  writeFileSync(new URL("../src/forecast/modern-coefficients.json", import.meta.url), JSON.stringify(model, null, 1) + "\n");
  // The 2025 held-out year for tests: local 04:00 to 21:00 readings, in the station file's own units.
  const lines = ["day,minute,octas,from,wind_dms,humidity_pct,temp_dc,rain_dmm"];
  for (const [day, list] of days) {
    if (yearOf(day) !== 2025) continue;
    for (const r of list) if (r.minute >= 240 && r.minute <= 1260)
      lines.push([day, r.minute, Math.round(r.cloud * 8), Number.isNaN(r.from) ? "" : r.from, Math.round(r.wind * 10), Math.round(r.humidity * 100), Math.round(r.temperature * 10), Math.round(r.precip * 10)].join(","));
  }
  writeFileSync(new URL("../src/forecast/knmi-240-2025.csv", import.meta.url), lines.join("\n") + "\n");
}
