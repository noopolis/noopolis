// Where Berlin's elevated railway bridges a street or the river, west to east. The ends of each bridge are its mapped
// abutments (OpenStreetMap), its clear height is the lowest one of the city's street survey, and its supports stand on
// the surveyed medians, kerbs and banks. Between two bridges the railway runs on brick arches.
import type { Point2 } from "./street-path-types.ts";

export interface RailBridge {
  readonly name: string;
  /** The left and right end of the first abutment, then the right and left end of the other. */
  readonly ring: readonly [Point2, Point2, Point2, Point2];
  /** Metres from the street to the lowest steel. */
  readonly clear: number;
  /** A street that runs through a brick arch instead of under steel. */
  readonly arch?: true;
  /** Rows of steel columns, one point a column. */
  readonly columns?: readonly (readonly Point2[])[];
  /** Stone piers, from end to end. */
  readonly piers?: readonly (readonly [Point2, Point2])[];
}

type Flat = readonly number[];
const points = (flat: Flat): Point2[] => Array.from({ length: flat.length / 2 }, (_, i): Point2 => [flat[2 * i]!, flat[2 * i + 1]!]);
const bridge = (name: string, clear: number, ring: Flat, columns: readonly Flat[] = [], piers: readonly Flat[] = []): RailBridge => ({
  name, clear, ring: points(ring) as [Point2, Point2, Point2, Point2],
  ...(columns.length && { columns: columns.map(points) }), ...(piers.length && { piers: piers.map((p) => points(p) as [Point2, Point2]) }),
});
const arch = (name: string, clear: number, ring: Flat): RailBridge => ({ ...bridge(name, clear, ring), arch: true });

// A tram's wire hangs 5.6 m over its rails, so the steel over a tram street starts at 5.75 m.
export const BERLIN_RAIL_BRIDGES: readonly RailBridge[] = [
  arch("Joachim-Karnatz-Allee", 4.2, [-1185, -52.3, -1182.68, -44.9, -1185.19, -44.11, -1187.5, -51.51]),
  arch("Joachim-Karnatz-Allee", 4.2, [-1166.78, -50.48, -1169.83, -57.63, -1167.41, -58.66, -1164.36, -51.51]),
  arch("Ingeborg-Drewitz-Allee", 4.2, [-1094.97, -108.99, -1089.67, -102.97, -1091.61, -101.27, -1096.91, -107.29]),
  arch("Ingeborg-Drewitz-Allee", 4.2, [-1083.19, -108.43, -1088.22, -114.71, -1086.2, -116.32, -1081.18, -110.04]),
  bridge("Alt-Moabit", 4.9, [-992.88, -194.79, -985.03, -193.32, -915.13, -256.9, -919.69, -264.24],
    [[-989.55, -195.7, -987.59, -195.33, -985.13, -194.86], [-980.48, -203.31, -978.5, -203.03, -976.03, -202.67]],
    [[-974.74, -211.99, -967.16, -209.58], [-965.68, -220.6, -958.83, -217.15], [-956.61, -229.2, -950.51, -224.72], [-947.54, -237.81, -941.88, -232.57], [-938.47, -246.41, -933.25, -240.42], [-929.41, -255.02, -924.31, -248.55]]),
  bridge("Alexanderufer", 6.27, [-682.77, -279.74, -682.48, -294.9, -758.01, -309.09, -760.62, -297.84],
    [[-687.42, -282.81, -687.43, -284.81, -687.47, -289.81, -687.48, -291.31, -687.51, -294.31, -687.52, -295.81], [-692.41, -284.96, -692.46, -287.46, -692.54, -291.96, -692.58, -293.96, -692.63, -296.46]],
    [[-701.85, -284.17, -701.32, -298.44], [-718.89, -288.14, -710.94, -300.24], [-732.29, -291.25, -724.66, -302.82], [-745.68, -294.37, -741.04, -305.9]]),
  bridge("Unterbaumstraße", 4.8, [-598.83, -199.69, -603.7, -193.09, -597.62, -183.06, -592.64, -189.61]),
  bridge("Reinhardtstraße", 4.8, [-581.28, -173.37, -589.45, -171.24, -583.3, -164.68, -575.31, -166.86]),
  arch("passage at Schiffbauerdamm", 4.0, [-556.36, -142.41, -552.57, -148.98, -550.47, -147.77, -554.27, -141.2]),
  bridge("Luisenstraße", 4.97, [-522.8, -136.03, -522.12, -128.17, -513.45, -126.28, -514.43, -134.18]),
  bridge("Spree, Schiffbauerdamm, Reichstagufer", 4.85, [-372.57, -108.43, -383.25, -99.41, -351.23, -79.88, -336.04, -96.95],
    [],
    [[-363.82, -105.68, -375.5, -94.68], [-341.44, -98.65, -355.93, -82.74]]),
  bridge("Friedrichstraße", 5.75, [-285.15, -79.58, -285.7, -59.83, -270.86, -60.23, -266.55, -74.7]),
  bridge("Planckstraße", 4.99, [-219.95, -65.54, -221, -72.98, -230.54, -72.3, -229.63, -64.75]),
  bridge("Geschwister-Scholl-Straße", 5.15, [-171.13, -70.84, -172.06, -78.47, -181.67, -77.29, -180.72, -69.75]),
  bridge("Am Kupfergraben", 4.8, [-84.85, -113.82, -89.76, -120.08, -110.53, -103.41, -105.62, -97.52],
    [[-96.84, -106.32, -97.78, -107.48, -99.04, -109.03, -99.99, -110.2], [-101.48, -102.67, -102.38, -103.87, -103.58, -105.47, -104.48, -106.67]]),
  bridge("Spree at the Museum Island", 4.8, [-25.88, -157.5, -33.73, -162.11, -54.16, -149.3, -48.76, -143.05]),
  bridge("Burgstraße", 5.75, [65.41, -171.1, 63.05, -178.9, 54.53, -178.3, 57.05, -170.69]),
  bridge("An der Spandauer Brücke", 5.75, [163.7, -201.07, 159.35, -208.45, 150.63, -204.76, 154.65, -196.65]),
  bridge("Rochstraße", 4.2, [250.61, -221.04, 248.91, -213.55, 251.86, -212.79, 254.86, -220.09]),
  bridge("Rosa-Luxemburg-Straße", 4.6, [294.53, -201.1, 291.11, -193.89, 298.21, -188.6, 302.81, -195.51]),
  bridge("Karl-Liebknecht-Straße", 5.75, [317.99, -185.19, 310.87, -179.06, 322.71, -169.22, 331.69, -176.2],
    [[321.89, -180.9, 320.4, -179.56, 318.91, -178.23, 316.67, -176.23]]),
  bridge("Rathausstraße", 5.75, [396.25, -113.56, 386.2, -104.84, 398.6, -94.11, 405.58, -100.63],
    [[397.31, -109.54, 394.66, -107.25, 393.15, -105.94, 390.12, -103.33], [403.68, -100.71, 401.85, -99.02, 400.75, -98, 398.55, -95.96]]),
  bridge("Grunerstraße", 4.58, [434.24, -68.11, 428.81, -63.14, 441.07, -49.21, 447, -54.18],
    [[436.4, -63.54, 435.62, -62.91, 434.06, -61.66, 432.89, -60.71], [439.05, -60.64, 438.27, -60.01, 436.72, -58.75, 435.56, -57.8], [441.73, -57.71, 439.43, -55.79, 438.28, -54.83]]),
  bridge("Voltairestraße", 5.16, [496.92, 54.01, 489.62, 56.94, 493.86, 64.74, 500.94, 61.81]),
  bridge("Schicklerstraße", 4.84, [527.2, 106.64, 520.08, 109.14, 523.25, 117.82, 530.37, 115.28]),
  bridge("Stralauer Straße", 4.6, [534.71, 127.54, 525.92, 126.84, 529.8, 138.02, 539.92, 141.26],
    [[534.82, 131.61, 532.83, 131.43, 530.83, 131.25, 528.84, 131.07], [535.75, 134.05, 533.76, 133.85, 531.77, 133.65, 529.78, 133.45]]),
  bridge("Alexanderstraße", 4.57, [553.08, 162.33, 552.13, 173.43, 560.6, 185.1, 561.47, 176.01],
    [[556.74, 168.83, 556.57, 172.33, 556.4, 175.82, 556.25, 178.82]]),
];
