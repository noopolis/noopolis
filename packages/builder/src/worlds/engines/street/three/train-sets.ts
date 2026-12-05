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
  model: TrainModel;
  name: string;
  cars: number;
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
  // The cars carrying a pantograph, counted from the leading cab.
  pantographs: readonly number[];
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
};

// Where the raised pantograph meets the contact wire, and the widest and tallest a body may be: the Dutch loading
// gauge for double-deck stock (4.70 m high, 3.15 m wide; pantographs lowered).
export const CONTACT_WIRE = 5.5;
export const LOADING_GAUGE = { height: 4.7, width: 3.15 } as const;

/** A car's length over the couplers: the driving cars at the ends, the rest between. */
export const carLength = (set: TrainSet, index: number): number => index === 0 || index === set.cars - 1 ? set.cab : set.middle;

/** A set's whole length over the couplers. */
export const setLength = (set: TrainSet): number => 2 * set.cab + (set.cars - 2) * set.middle;
