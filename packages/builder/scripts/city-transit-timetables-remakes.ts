// Researched operator timetable metadata for New York (MTA Subway & Buses), Berlin-Zehlendorf (S-Bahn S1 & BVG),
// and Amsterdam NDSM Wharf (GVB free IJ ferries & Noord buses).
import type { CityLineTimetable } from "./city-transit-timetable-types.ts";

export const NEW_YORK_TIMETABLES: readonly CityLineTimetable[] = [
  // MTA NYC Subway (underground)
  {
    osmRoutes: ["subway"], ref: "1", id: "mta-1", name: "1 Broadway-Seventh Ave", mode: "subway",
    colour: "#EE352E", operator: "MTA", underground: true,
    headway: { peak: 4, offPeak: 6, night: 15 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 34, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "A", id: "mta-a", name: "A Eighth Ave Express", mode: "subway",
    colour: "#0039A6", operator: "MTA", underground: true,
    headway: { peak: 5, offPeak: 8, night: 15 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 38, capacity: 450, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "E", id: "mta-e", name: "E Eighth Ave Local", mode: "subway",
    colour: "#0039A6", operator: "MTA", underground: true,
    headway: { peak: 5, offPeak: 8, night: 15 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 34, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "F", id: "mta-f", name: "F Sixth Ave Local", mode: "subway",
    colour: "#FF6319", operator: "MTA", underground: true,
    headway: { peak: 5, offPeak: 8, night: 15 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 34, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "Q", id: "mta-q", name: "Q Broadway Express", mode: "subway",
    colour: "#FCCC0A", operator: "MTA", underground: true,
    headway: { peak: 5, offPeak: 8, night: 15 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 36, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "6", id: "mta-6", name: "6 Lexington Ave Local", mode: "subway",
    colour: "#00933C", operator: "MTA", underground: true,
    headway: { peak: 4, offPeak: 6, night: 15 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 34, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "7", id: "mta-7", name: "7 Flushing Local", mode: "subway",
    colour: "#B933AD", operator: "MTA", underground: true,
    headway: { peak: 3, offPeak: 5, night: 12 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 34, capacity: 420, vehicleModel: "train",
  },
  // MTA Manhattan surface buses
  {
    osmRoutes: ["bus"], ref: "M42", id: "bus-m42", name: "M42 42nd St Crosstown", mode: "bus",
    colour: "#0039A6", operator: "MTA",
    headway: { peak: 5, offPeak: 8, night: 20 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 14, capacity: 80, vehicleModel: "nyc-bus",
  },
  {
    osmRoutes: ["bus"], ref: "M5", id: "bus-m5", name: "M5 Fifth & Sixth Ave", mode: "bus",
    colour: "#0039A6", operator: "MTA",
    headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
    speedKmh: 15, capacity: 80, vehicleModel: "nyc-bus",
  },
  {
    osmRoutes: ["bus"], ref: "M7", id: "bus-m7", name: "M7 Sixth & Seventh Ave", mode: "bus",
    colour: "#0039A6", operator: "MTA",
    headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 15, capacity: 80, vehicleModel: "nyc-bus",
  },
  {
    osmRoutes: ["bus"], ref: "M104", id: "bus-m104", name: "M104 Broadway & 42nd St", mode: "bus",
    colour: "#0039A6", operator: "MTA",
    headway: { peak: 7, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "01:00" },
    speedKmh: 15, capacity: 80, vehicleModel: "nyc-bus",
  },
  {
    osmRoutes: ["bus"], ref: "M15", id: "bus-m15", name: "M15 First & Second Ave", mode: "bus",
    colour: "#0039A6", operator: "MTA",
    headway: { peak: 6, offPeak: 8, night: 20 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
    speedKmh: 16, capacity: 85, vehicleModel: "nyc-bus",
  },
];

export const BERLIN_ZEHLENDORF_TIMETABLES: readonly CityLineTimetable[] = [
  {
    osmRoutes: ["light_rail", "train"], ref: "S1", id: "s1", name: "S1 Wannseebahn", mode: "train",
    colour: "#D474AE", operator: "S-Bahn Berlin",
    headway: { peak: 10, offPeak: 10, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
    speedKmh: 42, capacity: 400, vehicleModel: "sbahn-br481",
  },
  {
    osmRoutes: ["bus"], ref: "118", id: "bus-118", name: "Bus 118 Mexikoplatz", mode: "bus",
    colour: "#95276E", operator: "BVG",
    headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 18, capacity: 80, vehicleModel: "double-decker-bus",
  },
  {
    osmRoutes: ["bus"], ref: "622", id: "bus-622", name: "Bus 622 Krumme Lanke", mode: "bus",
    colour: "#95276E", operator: "BVG",
    headway: { peak: 15, offPeak: 20 }, dwellSeconds: 20, hours: { from: "05:30", to: "23:30" },
    speedKmh: 18, capacity: 75, vehicleModel: "double-decker-bus",
  },
];

export const AMSTERDAM_NDSM_TIMETABLES: readonly CityLineTimetable[] = [
  // Free GVB IJ ferries linking Centraal Station, Pontsteiger and NDSM Wharf
  {
    osmRoutes: ["ferry"], ref: "F4", id: "ferry-f4", name: "GVB Ferry F4 Centraal-NDSM", mode: "ferry",
    colour: "#005CA9", operator: "GVB",
    // Every 15 minutes by day and 30 at night; GVB sails the crossing in about 14 minutes, so 11 km/h on the course.
    headway: { peak: 15, offPeak: 15, night: 30 }, dwellSeconds: 30, hours: { from: "06:30", to: "01:30" },
    speedKmh: 11, capacity: 250, vehicleModel: "ferry",
  },
  {
    osmRoutes: ["ferry"], ref: "F7", id: "ferry-f7", name: "GVB Ferry F7 Pontsteiger-NDSM", mode: "ferry",
    colour: "#005CA9", operator: "GVB",
    headway: { peak: 20, offPeak: 20 }, dwellSeconds: 30, hours: { from: "06:30", to: "23:30" },
    speedKmh: 16, capacity: 200, vehicleModel: "ferry",
  },
  {
    osmRoutes: ["ferry"], ref: "F3", id: "ferry-f3", name: "GVB Ferry F3 Buiksloterweg", mode: "ferry",
    colour: "#005CA9", operator: "GVB",
    headway: { peak: 4, offPeak: 6, night: 12 }, dwellSeconds: 25, hours: { from: "00:00", to: "23:59" },
    speedKmh: 15, capacity: 250, vehicleModel: "ferry",
  },
  // GVB Noord buses along Klaprozenweg / NDSM
  {
    osmRoutes: ["bus"], ref: "35", id: "bus-35", name: "GVB Bus 35 Noord", mode: "bus",
    colour: "#005CA9", operator: "GVB",
    headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 18, capacity: 75, vehicleModel: "bus",
  },
  {
    osmRoutes: ["bus"], ref: "36", id: "bus-36", name: "GVB Bus 36 Noord", mode: "bus",
    colour: "#005CA9", operator: "GVB",
    headway: { peak: 10, offPeak: 15 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 18, capacity: 75, vehicleModel: "bus",
  },
  {
    osmRoutes: ["bus"], ref: "391", id: "bus-391", name: "R-net 391 NDSM-Centraal", mode: "bus",
    colour: "#B31942", operator: "EBS",
    headway: { peak: 10, offPeak: 15 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
    speedKmh: 20, capacity: 80, vehicleModel: "bus",
  },
];
