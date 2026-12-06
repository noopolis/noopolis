// Climate presets for the weather generator: monthly tables, January first. Observed normals (temperature,
// humidity, wind) drive the generator directly; the diurnal range and the model rates are calibrated so a simulated
// climate reproduces the observed daily range, rain days, totals, rain hours and fog days.
// docs/weather.md cites every observed figure and describes the calibration.

export type Monthly = readonly [number, number, number, number, number, number, number, number, number, number, number, number];

export interface ClimatePreset {
  id: string;
  name: string;
  // Observed daily mean temperature (C), relative humidity (%) and mean wind (m/s); the calibrated peak-to-trough
  // span of the diurnal temperature cycle (C), smaller than the observed Tmax - Tmin, which day-to-day swings widen.
  temperature: Monthly; range: Monthly; humidity: Monthly; wind: Monthly;
  // Model rates: fronts per day, hours a front's band rains on a point, the band's core rate (mm/h), shower cells
  // spawned per hour over the shower domain while showery, a shower's peak rate (mm/h), fair-weather afternoon
  // convection (chance per hour of turning showery), drizzle under overcast (mm/h) and fog onset (chance per calm night hour).
  fronts: Monthly; frontHours: Monthly; frontRate: Monthly; cells: Monthly; cellRate: Monthly;
  convection: Monthly; drizzle: Monthly; fog: Monthly;
  // Degrees the large-scale flow most often comes from, and how far each regime turns the wind from it
  // (fair, overcast, frontal, showery; positive veers clockwise).
  prevailing: number;
  veer: readonly [number, number, number, number];
  // Standard deviation of the day-to-day temperature anomaly (C).
  anomaly: number;
}

// Amsterdam: KNMI Schiphol (station 240) daily series 1991-2020.
export const amsterdamClimate: ClimatePreset = {
  id: "amsterdam", name: "Amsterdam",
  temperature: [3.8, 4.1, 6.5, 9.8, 13.3, 16.0, 18.1, 18.0, 15.1, 11.3, 7.4, 4.6],
  range: [2.66, 3.61, 5.25, 7.05, 7.22, 6.93, 6.92, 7.12, 6.31, 4.92, 3.36, 2.63],
  humidity: [87.3, 84.9, 81.0, 75.6, 74.5, 76.3, 77.2, 78.3, 81.8, 84.9, 88.4, 88.5],
  wind: [6.0, 5.8, 5.5, 4.8, 4.7, 4.5, 4.4, 4.2, 4.3, 4.9, 5.1, 5.6],
  fronts: [0.303, 0.21, 0.141, 0.095, 0.093, 0.102, 0.12, 0.13, 0.155, 0.22, 0.314, 0.356],
  frontHours: [6.19, 6.26, 6.38, 6.81, 6.86, 6.22, 5.89, 5.49, 5.94, 6.43, 6.68, 6.67],
  frontRate: [1.47, 1.49, 1.66, 2.06, 3.15, 4.25, 4.93, 4.54, 3.2, 2.2, 1.6, 1.44],
  cells: [1.08, 0.83, 0.75, 0.75, 0.87, 1.09, 1.2, 1.3, 1.36, 1.39, 1.28, 1.19],
  cellRate: [4.0, 4.5, 5.8, 7.5, 12.6, 17.9, 21.4, 18.2, 11.6, 7.3, 4.6, 3.6],
  convection: [0.0, 0.0, 0.004, 0.007, 0.013, 0.022, 0.028, 0.026, 0.019, 0.012, 0.007, 0.0],
  drizzle: [0.248, 0.216, 0.16, 0.174, 0.16, 0.19, 0.19, 0.163, 0.186, 0.182, 0.247, 0.263],
  fog: [0.19, 0.186, 0.108, 0.047, 0.014, 0.01, 0.012, 0.02, 0.036, 0.053, 0.089, 0.152],
  prevailing: 235, veer: [0, -10, -25, 45],
  anomaly: 2.6,
};

// A generic temperate city: a stylised mid-latitude climate, drier and more continental than Amsterdam, with
// westerly fronts.
export const temperateClimate: ClimatePreset = {
  id: "temperate", name: "Temperate",
  temperature: [1.0, 2.2, 6.0, 10.2, 14.8, 18.0, 20.0, 19.5, 15.6, 10.6, 5.6, 2.0],
  range: [3.19, 4.29, 6.39, 8.53, 9.41, 9.24, 9.23, 8.99, 8.08, 5.98, 3.9, 2.89],
  humidity: [82, 78, 72, 68, 68, 70, 70, 72, 76, 80, 84, 84],
  wind: [4.6, 4.6, 4.5, 4.1, 3.8, 3.6, 3.4, 3.3, 3.6, 4.0, 4.3, 4.6],
  fronts: [0.257, 0.179, 0.12, 0.081, 0.079, 0.087, 0.102, 0.111, 0.132, 0.187, 0.267, 0.303],
  frontHours: [5.57, 5.63, 5.74, 6.13, 6.18, 5.6, 5.3, 4.94, 5.34, 5.78, 6.01, 6.0],
  frontRate: [1.47, 1.49, 1.66, 2.06, 3.15, 4.25, 4.93, 4.54, 3.2, 2.2, 1.6, 1.44],
  cells: [1.19, 0.91, 0.82, 0.82, 0.95, 1.2, 1.32, 1.43, 1.49, 1.53, 1.41, 1.31],
  cellRate: [4.4, 4.9, 6.4, 8.3, 13.9, 19.7, 23.6, 20.0, 12.8, 8.1, 5.0, 3.9],
  convection: [0.0, 0.0, 0.006, 0.01, 0.019, 0.031, 0.039, 0.037, 0.027, 0.016, 0.01, 0.0],
  drizzle: [0.198, 0.172, 0.128, 0.139, 0.128, 0.152, 0.152, 0.13, 0.149, 0.145, 0.198, 0.211],
  fog: [0.171, 0.167, 0.097, 0.043, 0.012, 0.009, 0.011, 0.018, 0.032, 0.047, 0.08, 0.137],
  prevailing: 255, veer: [0, -10, -25, 45],
  anomaly: 3.0,
};

// Florence: WMO / Servizio Meteorologico AM / LaMMA Firenze Peretola (LIRQ) normals 1991-2020.
export const florenceClimate: ClimatePreset = {
  id: "florence", name: "Florence",
  temperature: [6.6, 7.6, 10.7, 14.0, 18.3, 22.6, 25.4, 25.4, 20.9, 16.1, 11.1, 7.0],
  range: [6.3, 7.2, 7.9, 8.6, 9.1, 9.8, 10.6, 10.6, 9.1, 7.6, 6.4, 6.0],
  humidity: [71.5, 67.3, 64.6, 64.7, 64.9, 62.9, 60.6, 60.5, 64.4, 70.5, 74.6, 74.1],
  wind: [2.1, 2.2, 2.5, 2.5, 2.5, 2.4, 2.2, 2.1, 2.1, 1.9, 1.9, 2.0],
  fronts: [0.145, 0.14, 0.125, 0.13, 0.105, 0.065, 0.032, 0.045, 0.095, 0.165, 0.195, 0.175],
  frontHours: [5.4, 5.4, 5.2, 5.0, 4.8, 4.4, 3.8, 4.0, 4.8, 5.6, 5.8, 5.6],
  frontRate: [2.0, 2.2, 2.3, 2.5, 2.9, 3.4, 4.2, 4.4, 3.8, 3.4, 3.0, 2.3],
  cells: [0.55, 0.55, 0.65, 0.85, 0.95, 0.85, 0.6, 0.75, 1.05, 1.15, 0.95, 0.65],
  cellRate: [4.5, 5.0, 6.2, 8.0, 11.5, 16.5, 20.5, 21.0, 15.5, 11.0, 7.2, 5.0],
  convection: [0.0, 0.0, 0.004, 0.01, 0.018, 0.024, 0.02, 0.024, 0.018, 0.01, 0.004, 0.0],
  drizzle: [0.12, 0.11, 0.09, 0.09, 0.07, 0.05, 0.03, 0.04, 0.07, 0.11, 0.14, 0.13],
  fog: [0.14, 0.11, 0.04, 0.015, 0.008, 0.003, 0.002, 0.004, 0.025, 0.065, 0.13, 0.14],
  prevailing: 260, veer: [0, -15, -35, 50],
  anomaly: 2.8,
};

// Paris: Meteo-France Paris-Montsouris (station 07156) daily normals 1991-2020.
export const parisClimate: ClimatePreset = {
  id: "paris", name: "Paris",
  temperature: [5.2, 5.9, 9.1, 12.1, 15.8, 19.0, 20.9, 20.8, 17.2, 12.8, 8.3, 5.7],
  range: [2.0, 3.4, 5.7, 6.8, 6.4, 7.2, 7.8, 8.1, 6.7, 4.3, 3.0, 1.9],
  humidity: [83, 78, 73, 69, 70, 69, 68, 71, 76, 82, 84, 84],
  wind: [3.3, 3.3, 3.1, 2.8, 2.8, 2.6, 2.5, 2.3, 2.5, 2.8, 3.1, 3.3],
  fronts: [0.12, 0.10, 0.09, 0.08, 0.085, 0.075, 0.065, 0.07, 0.07, 0.10, 0.13, 0.145],
  frontHours: [5.6, 5.4, 5.4, 5.6, 6.0, 5.4, 5.2, 5.1, 5.2, 5.6, 5.8, 5.8],
  frontRate: [2.4, 2.4, 2.5, 2.8, 4.4, 4.5, 5.2, 5.0, 3.5, 3.0, 2.6, 2.5],
  cells: [0.65, 0.6, 0.62, 0.7, 1.05, 0.95, 1.0, 0.98, 0.78, 0.82, 0.72, 0.7],
  cellRate: [6.0, 6.5, 8.0, 11.0, 21.0, 21.5, 26.0, 24.5, 15.5, 11.0, 7.5, 6.5],
  convection: [0.0, 0.0, 0.004, 0.008, 0.022, 0.024, 0.028, 0.027, 0.015, 0.008, 0.003, 0.0],
  drizzle: [0.09, 0.08, 0.065, 0.06, 0.065, 0.055, 0.05, 0.05, 0.06, 0.07, 0.09, 0.095],
  fog: [0.016, 0.014, 0.007, 0.004, 0.0015, 0.0015, 0.001, 0.002, 0.007, 0.013, 0.016, 0.02],
  prevailing: 240, veer: [0, -10, -25, 45],
  anomaly: 2.9,
};

// Berlin: DWD Berlin-Tempelhof (station 00433, WMO 10384) daily series 1991-2020 (hourly precip 1996-2020, fog 1991-2008).
export const berlinClimate: ClimatePreset = {
  id: "berlin", name: "Berlin",
  temperature: [1.2, 2.1, 5.2, 10.3, 14.7, 18.0, 20.2, 19.7, 15.2, 10.2, 5.4, 2.3],
  range: [1.55, 2.45, 4.35, 7.65, 7.90, 7.75, 7.95, 8.20, 6.35, 4.80, 1.75, 1.05],
  humidity: [84.4, 79.6, 73.7, 64.8, 64.8, 64.3, 64.8, 66.2, 73.6, 80.8, 86.1, 85.9],
  wind: [4.32, 4.27, 4.22, 3.84, 3.65, 3.60, 3.49, 3.29, 3.37, 3.55, 3.70, 4.10],
  fronts: [0.24, 0.18, 0.15, 0.09, 0.10, 0.10, 0.11, 0.10, 0.12, 0.16, 0.21, 0.25],
  frontHours: [9.6, 8.8, 8.5, 7.2, 7.0, 6.5, 6.8, 6.4, 7.4, 8.6, 9.2, 9.6],
  frontRate: [0.98, 0.92, 1.09, 1.21, 2.65, 3.50, 3.95, 3.40, 2.36, 1.44, 1.06, 0.94],
  cells: [0.68, 0.56, 0.58, 0.52, 0.82, 0.98, 1.08, 1.02, 0.82, 0.74, 0.68, 0.70],
  cellRate: [2.8, 3.0, 4.1, 5.5, 12.4, 17.8, 20.9, 17.0, 10.4, 5.8, 3.5, 2.7],
  convection: [0.0, 0.0, 0.002, 0.005, 0.015, 0.024, 0.030, 0.025, 0.014, 0.006, 0.002, 0.0],
  drizzle: [0.21, 0.17, 0.14, 0.09, 0.10, 0.10, 0.11, 0.09, 0.12, 0.15, 0.19, 0.21],
  fog: [0.017, 0.012, 0.016, 0.006, 0.004, 0.002, 0.001, 0.003, 0.012, 0.023, 0.032, 0.020],
  prevailing: 260, veer: [0, -10, -25, 45],
  anomaly: 3.1,
};

// Tokyo: JMA Tokyo Station (WMO 47662, Kitanomaru Park, Chiyoda-ku) 1991-2020 normals.
// Twice Amsterdam's annual rainfall (1598 mm) in fewer days (116): dry sunny winters, June-July Tsuyu rains,
// intense August convection, September-October Akisame/typhoon peaks, and rare fog (1-3 days/year).
export const tokyoClimate: ClimatePreset = {
  id: "tokyo", name: "Tokyo",
  temperature: [5.4, 6.1, 9.4, 14.3, 18.8, 21.9, 25.7, 26.9, 23.3, 18.0, 12.5, 7.7],
  range: [6.2, 6.1, 6.2, 6.3, 6.1, 5.4, 5.4, 5.5, 5.2, 5.0, 5.4, 5.6],
  humidity: [51.0, 52.0, 57.0, 62.0, 68.0, 75.0, 76.0, 74.0, 75.0, 71.0, 64.0, 56.0],
  wind: [3.0, 3.2, 3.3, 3.3, 3.1, 2.8, 2.6, 2.6, 2.7, 2.7, 2.7, 2.8],
  fronts: [0.065, 0.075, 0.145, 0.155, 0.16, 0.195, 0.165, 0.115, 0.185, 0.175, 0.115, 0.07],
  frontHours: [5.4, 5.5, 6.2, 6.4, 6.4, 7.0, 6.6, 5.8, 7.2, 7.4, 6.0, 5.4],
  frontRate: [2.8, 2.9, 3.8, 4.1, 4.2, 5.1, 5.4, 5.8, 6.8, 7.2, 3.9, 2.9],
  cells: [0.45, 0.5, 0.72, 0.78, 0.85, 1.05, 1.15, 1.25, 1.18, 1.02, 0.65, 0.45],
  cellRate: [6.0, 6.5, 9.5, 11.5, 13.5, 18.0, 22.0, 26.0, 24.0, 20.0, 10.5, 6.5],
  convection: [0.0, 0.0, 0.004, 0.008, 0.015, 0.024, 0.036, 0.044, 0.028, 0.014, 0.005, 0.0],
  drizzle: [0.04, 0.045, 0.09, 0.11, 0.12, 0.18, 0.14, 0.09, 0.15, 0.14, 0.08, 0.045],
  fog: [0.008, 0.008, 0.008, 0.006, 0.005, 0.008, 0.006, 0.005, 0.006, 0.007, 0.008, 0.008],
  prevailing: 340, veer: [0, -15, -35, 165],
  anomaly: 2.8,
};

// Rome: WMO Roma Ciampino (station 16239) 1991-2020 normals.
// Hot dry Mediterranean summers (31 C July-Aug highs, ~20-30 mm/mo), mild wet late autumn (108 mm Nov),
// gentle Tyrrhenian sea breeze (2.1-3.1 m/s) and infrequent winter valley fog.
export const romeClimate: ClimatePreset = {
  id: "rome", name: "Rome",
  temperature: [7.7, 8.2, 10.8, 13.7, 17.9, 22.4, 25.1, 25.7, 21.3, 17.3, 12.7, 8.7],
  range: [6.4, 7.2, 7.5, 7.8, 8.3, 8.8, 9.2, 9.2, 8.3, 7.4, 6.4, 6.1],
  humidity: [76.0, 74.0, 72.0, 72.0, 70.0, 66.0, 62.0, 63.0, 69.0, 74.0, 77.0, 77.0],
  wind: [2.7, 2.9, 3.0, 2.9, 2.8, 2.7, 2.7, 2.5, 2.4, 2.3, 2.6, 2.7],
  fronts: [0.135, 0.135, 0.12, 0.125, 0.095, 0.05, 0.025, 0.035, 0.095, 0.145, 0.185, 0.175],
  frontHours: [5.0, 5.0, 4.8, 4.6, 4.4, 3.8, 3.2, 3.4, 4.4, 5.2, 5.6, 5.4],
  frontRate: [2.2, 2.3, 2.3, 2.6, 2.9, 3.2, 3.8, 4.5, 4.0, 3.8, 3.6, 2.8],
  cells: [0.5, 0.5, 0.58, 0.72, 0.78, 0.55, 0.35, 0.45, 0.85, 1.05, 0.95, 0.65],
  cellRate: [4.8, 5.2, 6.0, 7.8, 10.5, 14.0, 17.5, 19.5, 16.5, 13.5, 9.5, 6.0],
  convection: [0.0, 0.0, 0.003, 0.008, 0.014, 0.015, 0.012, 0.016, 0.015, 0.01, 0.004, 0.0],
  drizzle: [0.09, 0.08, 0.07, 0.07, 0.05, 0.03, 0.02, 0.02, 0.05, 0.08, 0.11, 0.10],
  fog: [0.06, 0.05, 0.025, 0.01, 0.005, 0.002, 0.001, 0.002, 0.01, 0.03, 0.06, 0.065],
  prevailing: 235, veer: [0, -15, -35, 45],
  anomaly: 2.5,
};

export const climatePresets: readonly ClimatePreset[] = [temperateClimate, amsterdamClimate, florenceClimate, parisClimate, berlinClimate, tokyoClimate, romeClimate];
export const climatePreset = (id: string | undefined): ClimatePreset | undefined => climatePresets.find(p => p.id === id);

// Mid-month day of year (0 = 1 January) for each month.
export const monthMidDays: Monthly = [15, 45, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];

// The two-harmonic seasonal curve through a monthly table, as in WGEN: [mean, cos1, sin1, cos2, sin2] over the
// angle 2 pi day / 365. Twelve evenly spaced months make the least-squares fit a discrete Fourier sum.
export function seasonalCurve(table: Monthly): [number, number, number, number, number] {
  const coefficients: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  table.forEach((value, month) => {
    const angle = 2 * Math.PI * (monthMidDays[month] ?? 0) / 365;
    coefficients[0] += value / 12;
    coefficients[1] += value * Math.cos(angle) / 6; coefficients[2] += value * Math.sin(angle) / 6;
    coefficients[3] += value * Math.cos(2 * angle) / 6; coefficients[4] += value * Math.sin(2 * angle) / 6;
  });
  return coefficients;
}

export const seasonalValue = ([a0, a1, b1, a2, b2]: readonly number[], day: number): number => {
  const angle = 2 * Math.PI * day / 365;
  return (a0 ?? 0) + (a1 ?? 0) * Math.cos(angle) + (b1 ?? 0) * Math.sin(angle) + (a2 ?? 0) * Math.cos(2 * angle) + (b2 ?? 0) * Math.sin(2 * angle);
};
