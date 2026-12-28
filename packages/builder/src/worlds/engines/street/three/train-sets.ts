// The train sets a skin can dress a railway service as, each measured after the real fleet it is drawn from. Every
// figure is in metres: lengths over the couplers, heights over the rail heads. The mesh builder (train-car-mesh.ts)
// turns a set into cars; the consist (train-consist.ts) strings them along a track.
import type { TrainModel } from "@noopolis/model";

export interface TrainLivery {
  body: string;
  // Below the body side: the skirt and underframe.
  skirt: string;
  roof: string;
  // The glazing; it glows at night.
  glass: string;
  door: string;
  // A band the windows sit in (ICNG, VIRM), one colour or one per window row, or none: the body shows between them.
  // `pad` is how far it reaches below and above the windows.
  band?: string | readonly string[];
  pad?: readonly [below: number, above: number];
  // A stripe along the side under the windows (ICE red, Eurostar yellow), its bottom and height.
  stripe?: { color: string; y: number; h: number };
  // A low band along the body's foot (NS blue).
  foot?: string;
  // The cab front: the mask round the windscreen and the nose's lower face.
  mask: string;
  nose: string;
  // The cab front over the windscreen, when it is painted apart from the nose (NS's dark brow).
  brow?: string;
  // The very tip of a pointed nose, when it is painted apart.
  tip?: string;
}

export interface TrainSet {
  // The fleet's id: a skin's train model, or an urban fleet (transit-sets.ts).
  model: string;
  name: string;
  // Cars in one unit, and the units coupled into one train, each with its own two cabs (an S-Bahn Vollzug is two
  // Halbzuege, cab to cab in the middle).
  cars: number;
  units?: number;
  // Lengths of the driving cars and of the cars between them.
  cab: number;
  middle: number;
  width: number;
  // The body's roof over the rail heads, its underside, and the floor at the doors.
  height: number;
  underside: number;
  floor: number;
  // Window rows as [bottom, top]: two for a double-deck car, whose ends over the bogies have one row between them.
  rows: readonly (readonly [number, number])[];
  endRow?: readonly [number, number];
  // Window pitch along the side, and the pillar between two windows.
  pitch: number;
  pillar: number;
  // Doors per side of each car, their middles in from the car's ends (one door sits at the rear), width and height.
  doors: number;
  doorInset: number;
  doorWidth: number;
  doorHeight: number;
  // The cab's nose: its length and form. A blunt cab slopes its windscreen; a pointed one sweeps down to a low tip.
  nose: number;
  form: "blunt" | "pointed";
  // Cars share a bogie at each joint (Jacobs bogies) instead of riding on two of their own.
  articulated: boolean;
  // Bogie pivots in from a car's ends, the wheelbase of a bogie and the wheel radius.
  pivot: number;
  wheelbase: number;
  wheel: number;
  // The cars carrying a pantograph, counted from the leading cab, and the contact wire's height over the rails when it
  // is not the railway's (CONTACT_WIRE): a tram's street wire hangs lower.
  pantographs: readonly number[];
  contact?: number;
  // Each car's one door per side stands at its middle (a low-floor tram's modules) instead of `doorInset` from its end.
  centreDoors?: boolean;
  // The door leaves are drawn apart, to slide open at a stop (transit-sets.ts); the car itself shows the doorway.
  leaves?: boolean;
  // The fleet model of the cars between the cabs, where the set's own holds the cabs alone.
  middles?: string;
  livery: TrainLivery;
}

// Colours measured from photographs of the trains at Amsterdam Centraal (reference sources in the commit), set a
// little deeper than the sunlit samples so the shaded sides keep them: NS yellow and blue, the pale blue round the
// VIRM's upper deck and the dark brow over NS cab windscreens.
const NS_YELLOW = "#ffc917", NS_BLUE = "#1f449e", NS_PALE_BLUE = "#8fa3d6", NS_BROW = "#1c2638";
const UNDERFRAME = "#33373a", NS_ROOF = "#8d9396", NS_GLASS = "#1e2a31";

export const TRAIN_SETS: Readonly<Record<TrainModel, TrainSet>> = {
  // VIRM-VI: 161.9 m in six cars, 4.64 m tall, 3.02 m wide, lower and upper deck between the doors, Flow livery.
  "ns-virm": {
    model: "ns-virm", name: "NS VIRM double-deck intercity", cars: 6, cab: 27.26, middle: 26.46, width: 3.02, height: 4.64,
    underside: .58, floor: .8, rows: [[1.05, 1.85], [3.0, 3.85]], endRow: [1.95, 2.8], pitch: 2.1, pillar: .32,
    doors: 2, doorInset: 4.3, doorWidth: 1.3, doorHeight: 2.05, nose: 2.2, form: "blunt", articulated: false, pivot: 2.6, wheelbase: 2.5, wheel: .46,
    pantographs: [3],
    livery: { body: NS_YELLOW, skirt: UNDERFRAME, roof: NS_ROOF, glass: NS_GLASS, door: NS_BLUE, foot: NS_BLUE, band: [NS_BLUE, NS_PALE_BLUE], pad: [.32, .26],
      mask: "#16191c", nose: NS_YELLOW, brow: NS_BROW },
  },
  // ICNG-8: 164.9 m in eight cars, single deck, yellow with a blue band over the windows that rises into the black cab.
  "ns-icng": {
    model: "ns-icng", name: "NS ICNG intercity", cars: 8, cab: 21.04, middle: 20.47, width: 2.82, height: 4.1,
    underside: .62, floor: .81, rows: [[1.45, 2.45]], pitch: 1.75, pillar: .26,
    doors: 1, doorInset: 3.2, doorWidth: 1.6, doorHeight: 2.0, nose: 3.0, form: "blunt", articulated: false, pivot: 2.4, wheelbase: 2.6, wheel: .43,
    pantographs: [2, 5],
    livery: { body: NS_YELLOW, skirt: UNDERFRAME, roof: NS_ROOF, glass: NS_GLASS, door: NS_YELLOW, band: NS_BLUE, mask: "#121416", nose: NS_YELLOW, brow: NS_BROW },
  },
  // SNG-IV: 75.76 m in four cars on shared bogies, 2.88 m wide, a low floor level with the 76 cm platforms.
  "ns-sng": {
    model: "ns-sng", name: "NS SNG sprinter", cars: 4, cab: 21.68, middle: 16.2, width: 2.88, height: 4.0,
    underside: .42, floor: .76, rows: [[1.3, 2.45]], pitch: 1.6, pillar: .2,
    doors: 2, doorInset: 3.7, doorWidth: 1.3, doorHeight: 2.0, nose: 2.0, form: "blunt", articulated: true, pivot: 2.2, wheelbase: 2.2, wheel: .38,
    pantographs: [1],
    livery: { body: NS_YELLOW, skirt: UNDERFRAME, roof: NS_ROOF, glass: NS_GLASS, door: NS_BLUE, foot: NS_BLUE, mask: "#16191c", nose: NS_YELLOW,
      brow: NS_BROW },
  },
  // ICE 3neo (class 408): 200.7 m in eight cars, 2.92 m wide, white with the red stripe and a long pointed nose.
  "db-ice-3neo": {
    model: "db-ice-3neo", name: "DB ICE 3neo", cars: 8, cab: 25.84, middle: 24.84, width: 2.92, height: 3.89,
    underside: .45, floor: 1.25, rows: [[1.55, 2.4]], pitch: 1.9, pillar: .22,
    doors: 1, doorInset: 1.5, doorWidth: .9, doorHeight: 1.95, nose: 6.2, form: "pointed", articulated: false, pivot: 3.7, wheelbase: 2.5, wheel: .46,
    pantographs: [2, 5],
    livery: { body: "#f1f2ee", skirt: "#9da3a8", roof: "#d6d9d8", glass: "#1a1d21", door: "#e3e5e2", band: "#1a1d21",
      stripe: { color: "#e2001a", y: 1.12, h: .2 }, mask: "#1a1d21", nose: "#f1f2ee" },
  },
  // Eurostar e320 (class 374): 16 cars, 2.95 m wide, a silver Velaro body with a tall blue band over the windows, a
  // yellow line under it and a yellow nose.
  "eurostar-e320": {
    model: "eurostar-e320", name: "Eurostar e320", cars: 16, cab: 25.7, middle: 24.2, width: 2.95, height: 3.89,
    underside: .45, floor: 1.25, rows: [[1.55, 2.4]], pitch: 1.9, pillar: .22,
    doors: 1, doorInset: 1.5, doorWidth: .9, doorHeight: 1.95, nose: 6.2, form: "pointed", articulated: false, pivot: 3.7, wheelbase: 2.5, wheel: .46,
    pantographs: [3, 12],
    livery: { body: "#b8babd", skirt: "#4f545b", roof: "#a6abb2", glass: "#10141c", door: "#2c4590", band: "#2c4590", pad: [.5, .62],
      stripe: { color: "#f7e01c", y: .9, h: .14 }, mask: "#10141c", nose: "#b8babd", tip: "#f7e01c" },
  },
  // Frecciarossa 1000 (ETR 400): 202.0 m in eight cars, 2.92 m wide, coral red with silver skirt, dark window band and white stripe.
  "fs-frecciarossa-1000": {
    model: "fs-frecciarossa-1000", name: "Trenitalia Frecciarossa 1000", cars: 8, cab: 26.2, middle: 24.93, width: 2.92, height: 3.8,
    underside: .45, floor: 1.2, rows: [[1.52, 2.36]], pitch: 1.9, pillar: .22,
    doors: 1, doorInset: 1.5, doorWidth: .9, doorHeight: 1.95, nose: 5.8, form: "pointed", articulated: false, pivot: 3.7, wheelbase: 2.5, wheel: .46,
    pantographs: [2, 5],
    livery: { body: "#d40d05", skirt: "#a0c5c9", roof: "#7a7d80", glass: "#161a1f", door: "#d40d05", band: "#161a1f", pad: [.12, .14],
      stripe: { color: "#eceee9", y: 1.16, h: .18 }, mask: "#161a1f", nose: "#d40d05" },
  },
  // Italo EVO (ETR 675): 187.3 m in seven cars, 2.83 m wide, deep metallic bordeaux with gold stripe and dark roof.
  "italo-evo": {
    model: "italo-evo", name: "Italo EVO", cars: 7, cab: 27.65, middle: 26.4, width: 2.83, height: 3.85,
    underside: .45, floor: 1.22, rows: [[1.55, 2.4]], pitch: 1.9, pillar: .22,
    doors: 1, doorInset: 1.5, doorWidth: .9, doorHeight: 1.95, nose: 5.4, form: "pointed", articulated: false, pivot: 3.7, wheelbase: 2.5, wheel: .46,
    pantographs: [2, 5],
    livery: { body: "#6b1224", skirt: "#2d2a2d", roof: "#4e3036", glass: "#15181d", door: "#6b1224", band: "#15181d",
      stripe: { color: "#c8a04b", y: 1.15, h: .18 }, mask: "#15181d", nose: "#6b1224" },
  },
  // Trenitalia Regionale Rock (ETR 521): 136.8 m in five double-deck cars, slate upper, grey lower, cobalt band and yellow-gold doors.
  "fs-rock": {
    model: "fs-rock", name: "Trenitalia Regionale Rock", cars: 5, cab: 28.1, middle: 26.87, width: 2.8, height: 4.3,
    underside: .48, floor: .76, rows: [[1.02, 1.82], [2.75, 3.55]], endRow: [1.85, 2.68], pitch: 2.0, pillar: .3,
    doors: 2, doorInset: 4.4, doorWidth: 1.3, doorHeight: 2.0, nose: 2.4, form: "blunt", articulated: false, pivot: 2.6, wheelbase: 2.5, wheel: .46,
    pantographs: [1, 3],
    livery: { body: "#5d6771", skirt: UNDERFRAME, roof: "#3c4a5e", glass: "#191e24", door: "#f0a845", foot: "#092781", band: "#092781",
      pad: [.2, .18], stripe: { color: "#f0a845", y: .72, h: .11 }, mask: "#191e24", nose: "#5d6771", brow: "#3c4a5e" },
  },
  // Trenitalia Regionale Pop (ETR 104): 84.2 m in four articulated single-deck cars; roof body at 4.19 m keeps folded pantograph inside 4.70 m gauge.
  "fs-pop": {
    model: "fs-pop", name: "Trenitalia Regionale Pop", cars: 4, cab: 22.8, middle: 19.3, width: 2.82, height: 4.19,
    underside: .44, floor: .76, rows: [[1.32, 2.46]], pitch: 1.7, pillar: .22,
    doors: 2, doorInset: 3.8, doorWidth: 1.3, doorHeight: 2.0, nose: 2.2, form: "blunt", articulated: true, pivot: 2.2, wheelbase: 2.2, wheel: .38,
    pantographs: [1],
    livery: { body: "#5d6771", skirt: UNDERFRAME, roof: "#3c4a5e", glass: "#191e24", door: "#f0a845", foot: "#092781", band: "#092781",
      pad: [.14, .18], stripe: { color: "#f0a845", y: .98, h: .14 }, mask: "#191e24", nose: "#5d6771", brow: "#3c4a5e" },
  },
  // SNCF TGV Duplex Carmillon: 10 cars (2 end power cars + 8 articulated double-deck trailers), 200.2 m, 2.90 m wide, 4.30 m tall.
  "sncf-tgv-duplex": {
    model: "sncf-tgv-duplex", name: "SNCF TGV Duplex Carmillon", cars: 10, cab: 22.15, middle: 19.49, width: 2.9, height: 4.3,
    underside: .52, floor: .85, rows: [[1.0, 1.75], [2.75, 3.55]], endRow: [1.85, 2.6], pitch: 1.85, pillar: .24,
    doors: 2, doorInset: 3.5, doorWidth: .9, doorHeight: 1.95, nose: 5.8, form: "pointed", articulated: true, pivot: 2.5, wheelbase: 2.5, wheel: .42,
    pantographs: [0, 9],
    livery: { body: "#eef0f2", skirt: "#484e54", roof: "#484e54", glass: "#1a1d21", door: "#c8102e", band: "#1b1f24",
      stripe: { color: "#c8102e", y: .7, h: .14 }, mask: "#1b1f24", nose: "#eef0f2" },
  },
  // SNCF Transilien R Regio 2N: 8 articulated double-deck cars, ~110 m, 2.99 m wide, 4.32 m tall, IDFM livery.
  "sncf-regio2n": {
    model: "sncf-regio2n", name: "SNCF Transilien R Regio 2N", cars: 8, cab: 15.8, middle: 13.07, width: 2.99, height: 4.32,
    underside: .5, floor: .85, rows: [[.95, 1.75], [2.75, 3.55]], endRow: [1.85, 2.55], pitch: 1.65, pillar: .22,
    doors: 2, doorInset: 3.1, doorWidth: 1.3, doorHeight: 2.0, nose: 2.1, form: "blunt", articulated: true, pivot: 2.1, wheelbase: 2.2, wheel: .42,
    pantographs: [1, 6],
    livery: { body: "#eef0f2", skirt: "#8d949c", roof: "#8d949c", glass: "#1a1d21", door: "#6ec4e8", band: "#171a1e", pad: [.12, .14],
      stripe: { color: "#6ec4e8", y: .63, h: .18 }, mask: "#171a1e", nose: "#eef0f2", brow: "#6ec4e8" },
  },
  // RATP/SNCF RER A MI 09: 5 double-deck cars, 112 m, 2.90 m wide, 4.32 m tall, RATP jade-green foot and IDFM sky-blue brow.
  "ratp-mi09": {
    model: "ratp-mi09", name: "RATP/SNCF RER A MI 09", cars: 5, cab: 22.4, middle: 22.4, width: 2.9, height: 4.32,
    underside: .5, floor: .85, rows: [[.95, 1.75], [2.75, 3.55]], endRow: [1.85, 2.55], pitch: 1.9, pillar: .26,
    doors: 2, doorInset: 4.0, doorWidth: 1.5, doorHeight: 2.0, nose: 2.0, form: "blunt", articulated: false, pivot: 2.6, wheelbase: 2.5, wheel: .44,
    pantographs: [1, 3],
    livery: { body: "#eef0f2", skirt: "#33373a", roof: "#8d949c", glass: "#1a1d21", door: "#c8102e", band: "#1b1f24",
      foot: "#00aa91", mask: "#1b1f24", nose: "#eef0f2", brow: "#6ec4e8" },
  },
  // S-Bahn Berlin BR 481/482 Vollzug: two four-car Halbzuege, 147.2 m in eight cars, 3.00 m wide, 3.59 m tall, ochre
  // upper body, ruby-red lower band, dark charcoal cab mask and third-rail pickup (no pantographs).
  "sbahn-br481": {
    model: "sbahn-br481", name: "S-Bahn Berlin BR 481", cars: 4, units: 2, cab: 18.4, middle: 18.4, width: 3.0, height: 3.59,
    underside: .46, floor: 1.0, rows: [[1.52, 2.58]], pitch: 1.85, pillar: .22,
    doors: 2, doorInset: 3.2, doorWidth: 1.3, doorHeight: 1.95, nose: 1.4, form: "blunt", articulated: false, pivot: 2.4, wheelbase: 2.1, wheel: .41,
    pantographs: [],
    livery: { body: "#efb344", skirt: "#2b2f33", roof: "#6b7075", glass: "#1d2228", door: "#efb344", foot: "#c32335",
      stripe: { color: "#c32335", y: .48, h: 1.01 }, mask: "#2b2f33", nose: "#c32335", brow: "#c32335" },
  },
  // ODEG Siemens Desiro HC (RE1 Stadtbahn): 105.25 m in four cars, 2.82 m wide, 4.64 m tall double-deck regional
  // express in slate grey with yellow and green accents.
  "odeg-desiro-hc": {
    model: "odeg-desiro-hc", name: "ODEG Desiro HC RE1", cars: 4, cab: 26.23, middle: 26.4, width: 2.82, height: 4.64,
    underside: .52, floor: .78, rows: [[1.05, 1.85], [3.0, 3.85]], endRow: [1.95, 2.8], pitch: 2.0, pillar: .28,
    doors: 2, doorInset: 4.2, doorWidth: 1.3, doorHeight: 2.0, nose: 2.4, form: "blunt", articulated: false, pivot: 2.6, wheelbase: 2.5, wheel: .45,
    pantographs: [1],
    livery: { body: "#3a3f45", skirt: "#262a2e", roof: "#6c7278", glass: "#182026", door: "#e8b923", foot: "#007a4d",
      band: ["#1e2328", "#22272c"], pad: [.22, .22], stripe: { color: "#e8b923", y: 2.08, h: .24 }, mask: "#181c20", nose: "#e8b923", brow: "#007a4d" },
  },
  // DB Regio Twindexx Vario / KISS (RE2/RE7/RE8): 105.6 m in four double-deck cars, 2.82 m wide, 4.63 m tall,
  // traffic-red body with light grey doors.
  "db-twindexx": {
    model: "db-twindexx", name: "DB Regio Twindexx", cars: 4, cab: 26.8, middle: 26.4, width: 2.82, height: 4.63,
    underside: .54, floor: .78, rows: [[1.05, 1.85], [3.0, 3.85]], endRow: [1.95, 2.8], pitch: 2.05, pillar: .3,
    doors: 2, doorInset: 4.3, doorWidth: 1.3, doorHeight: 2.0, nose: 2.2, form: "blunt", articulated: false, pivot: 2.6, wheelbase: 2.5, wheel: .45,
    pantographs: [1],
    livery: { body: "#c91f28", skirt: "#383c40", roof: "#787d82", glass: "#1a2026", door: "#ebedea", foot: "#474c52",
      band: ["#1d2228", "#1d2228"], pad: [.18, .18], mask: "#1a1e22", nose: "#c91f28", brow: "#1a1e22" },
  },
  // Tokaido Shinkansen N700S: 16 cars (404.7 m), 3.36 m wide, 3.60 m tall, glossy white with dual cobalt blue stripes.
  "jr-n700s": {
    model: "jr-n700s", name: "Tokaido Shinkansen N700S", cars: 16, cab: 27.35, middle: 25.0, width: 3.36, height: 3.60,
    underside: .45, floor: .96, rows: [[1.62, 2.24]], pitch: 1.04, pillar: .34,
    doors: 1, doorInset: 1.6, doorWidth: .9, doorHeight: 1.9, nose: 7.2, form: "pointed", articulated: false, pivot: 3.75, wheelbase: 2.5, wheel: .43,
    pantographs: [4, 11],
    livery: { body: "#f2f4f7", skirt: "#cfd4da", roof: "#dde2e8", glass: "#16202a", door: "#e6eaef", band: "#16202a", pad: [.05, .05],
      stripe: { color: "#004b93", y: 1.22, h: .28 }, mask: "#16202a", nose: "#f2f4f7", tip: "#f2f4f7" },
  },
  // Tohoku Shinkansen E5: 10 cars (253.0 m), 3.35 m wide, 3.65 m tall, Tokiwa teal-green upper, Hayate pink stripe, Hiu white hull.
  "jr-e5": {
    model: "jr-e5", name: "Tohoku Shinkansen E5", cars: 10, cab: 26.5, middle: 25.0, width: 3.35, height: 3.65,
    underside: .45, floor: .96, rows: [[1.62, 2.24]], pitch: 1.04, pillar: .34,
    doors: 1, doorInset: 1.6, doorWidth: .9, doorHeight: 1.9, nose: 8.4, form: "pointed", articulated: false, pivot: 3.75, wheelbase: 2.5, wheel: .43,
    pantographs: [2, 6],
    livery: { body: "#008c8d", skirt: "#d8dee3", roof: "#008c8d", glass: "#162228", door: "#eef2f5", foot: "#eef2f5",
      band: "#162228", pad: [.05, .05], stripe: { color: "#e05a97", y: 1.24, h: .24 }, mask: "#162228", nose: "#008c8d", tip: "#008c8d" },
  },
  // JR East E235-0 Yamanote Line: 11 cars (220 m), 2.95 m wide, 3.62 m tall, stainless steel with uguisu yellow-green doors and mask.
  "jr-e235": {
    model: "jr-e235", name: "JR Yamanote E235-0", cars: 11, cab: 20.0, middle: 20.0, width: 2.95, height: 3.62,
    underside: .5, floor: 1.13, rows: [[1.58, 2.52]], pitch: 2.0, pillar: .3,
    doors: 2, doorInset: 2.8, doorWidth: 1.3, doorHeight: 1.95, nose: 1.4, form: "blunt", articulated: false, pivot: 2.8, wheelbase: 2.1, wheel: .43,
    pantographs: [2, 5, 8],
    livery: { body: "#cfd3d6", skirt: "#4c5156", roof: "#adb3b8", glass: "#1c252d", door: "#80c241",
      stripe: { color: "#80c241", y: 2.7, h: .24 }, mask: "#181d22", nose: "#80c241", brow: "#181d22" },
  },
  // JR East E233-0 Chuo Rapid: 10 cars (200 m), 2.95 m wide, 3.62 m tall, stainless steel with vermilion orange stripe.
  "jr-e233": {
    model: "jr-e233", name: "JR Chuo Rapid E233-0", cars: 10, cab: 20.0, middle: 20.0, width: 2.95, height: 3.62,
    underside: .5, floor: 1.13, rows: [[1.58, 2.52]], pitch: 2.0, pillar: .3,
    doors: 2, doorInset: 2.8, doorWidth: 1.3, doorHeight: 1.95, nose: 1.5, form: "blunt", articulated: false, pivot: 2.8, wheelbase: 2.1, wheel: .43,
    pantographs: [2, 5, 8],
    livery: { body: "#cfd3d6", skirt: "#4c5156", roof: "#adb3b8", glass: "#1c252d", door: "#cfd3d6",
      stripe: { color: "#eb5c01", y: 1.18, h: .32 }, mask: "#181d22", nose: "#eb5c01", brow: "#eb5c01" },
  },
  // JR East E233-1000 Keihin-Tohoku: 10 cars (200 m), 2.95 m wide, 3.62 m tall, stainless steel with sky blue stripe.
  "jr-e233-kt": {
    model: "jr-e233-kt", name: "JR Keihin-Tohoku E233-1000", cars: 10, cab: 20.0, middle: 20.0, width: 2.95, height: 3.62,
    underside: .5, floor: 1.13, rows: [[1.58, 2.52]], pitch: 2.0, pillar: .3,
    doors: 2, doorInset: 2.8, doorWidth: 1.3, doorHeight: 1.95, nose: 1.5, form: "blunt", articulated: false, pivot: 2.8, wheelbase: 2.1, wheel: .43,
    pantographs: [2, 5, 8],
    livery: { body: "#cfd3d6", skirt: "#4c5156", roof: "#adb3b8", glass: "#1c252d", door: "#cfd3d6",
      stripe: { color: "#00b2e5", y: 1.18, h: .32 }, mask: "#181d22", nose: "#00b2e5", brow: "#00b2e5" },
  },
};

// Where the raised pantograph meets the contact wire, and the widest and tallest a body may be: Shinkansen width
// (3.40 m) and Dutch double-deck height (4.70 m, pantographs lowered).
export const CONTACT_WIRE = 5.5;
export const LOADING_GAUGE = { height: 4.7, width: 3.45 } as const;

/** A car's length over the couplers: the driving cars at the ends, the rest between. */
export const carLength = (set: TrainSet, index: number): number => {
  const inUnit = index % set.cars;
  return inUnit === 0 || inUnit === set.cars - 1 ? set.cab : set.middle;
};
/** Every car of the train, over all its coupled units. */
export const carCount = (set: TrainSet): number => set.cars * (set.units ?? 1);

/** A set's whole length over the couplers. */
export const setLength = (set: TrainSet): number => (set.units ?? 1) * (2 * set.cab + (set.cars - 2) * set.middle);
