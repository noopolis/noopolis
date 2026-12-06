// Researched RATP/SNCF/IDFM weekday timetable metadata for central Paris (docs/cities/paris/transit.md).
import type { CityLineTimetable } from "./city-transit-timetable-types.ts";

export const PARIS_TIMETABLES: readonly CityLineTimetable[] = [
  // RATP Metro (underground inside central Paris, except Line 6 Bir-Hakeim viaduct and Line 5 Austerlitz viaduct)
  {
    osmRoutes: ["subway"], ref: "1", id: "m1", name: "Metro 1", mode: "subway",
    colour: "#FFBE00", operator: "RATP", underground: true,
    headway: { peak: 2.5, offPeak: 4, night: 7 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 30, capacity: 700, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "3", id: "m3", name: "Metro 3", mode: "subway",
    colour: "#837902", operator: "RATP", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 26, capacity: 500, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "4", id: "m4", name: "Metro 4", mode: "subway",
    colour: "#A0006E", operator: "RATP", underground: true,
    headway: { peak: 2.5, offPeak: 4, night: 8 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 600, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "5", id: "m5", name: "Metro 5", mode: "subway",
    colour: "#FF7E2E", operator: "RATP",
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 550, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "6", id: "m6", name: "Metro 6", mode: "subway",
    colour: "#6ECA97", operator: "RATP",
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 550, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "7", id: "m7", name: "Metro 7", mode: "subway",
    colour: "#FA9ABA", operator: "RATP", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 570, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "8", id: "m8", name: "Metro 8", mode: "subway",
    colour: "#D282BE", operator: "RATP", underground: true, preferStop: "Invalides",
    headway: { peak: 3.5, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 570, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "9", id: "m9", name: "Metro 9", mode: "subway",
    colour: "#B6BD00", operator: "RATP", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 570, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "10", id: "m10", name: "Metro 10", mode: "subway",
    colour: "#DC9600", operator: "RATP", underground: true,
    headway: { peak: 4, offPeak: 6, night: 12 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 26, capacity: 500, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "11", id: "m11", name: "Metro 11", mode: "subway",
    colour: "#704B1C", operator: "RATP", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 500, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "12", id: "m12", name: "Metro 12", mode: "subway",
    colour: "#00643C", operator: "RATP", underground: true,
    headway: { peak: 3.5, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 26, capacity: 500, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "13", id: "m13", name: "Metro 13", mode: "subway",
    colour: "#82C8E6", operator: "RATP", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 28, capacity: 570, vehicleModel: "ratp-metro",
  },
  {
    osmRoutes: ["subway"], ref: "14", id: "m14", name: "Metro 14", mode: "subway",
    colour: "#62259D", operator: "RATP", underground: true,
    headway: { peak: 2, offPeak: 3.5, night: 7 }, dwellSeconds: 20, hours: { from: "05:30", to: "01:15" },
    speedKmh: 40, capacity: 900, vehicleModel: "ratp-metro",
  },
  // RER A, B and C (regional express rail underground through central Paris)
  {
    osmRoutes: ["train"], ref: "A", id: "rer-a", name: "RER A", mode: "train",
    colour: "#E3051C", operator: "RATP/SNCF", underground: true,
    headway: { peak: 2.5, offPeak: 5, night: 12 }, dwellSeconds: 30, hours: { from: "05:15", to: "00:45" },
    speedKmh: 55, capacity: 1000, vehicleModel: "train",
  },
  {
    osmRoutes: ["train"], ref: "B", id: "rer-b", name: "RER B", mode: "train",
    colour: "#5291CE", operator: "RATP/SNCF", underground: true,
    headway: { peak: 3, offPeak: 6, night: 15 }, dwellSeconds: 30, hours: { from: "05:15", to: "00:45" },
    speedKmh: 50, capacity: 850, vehicleModel: "train",
  },
  {
    osmRoutes: ["train"], ref: "C", id: "rer-c", name: "RER C", mode: "train",
    colour: "#FFCD2C", operator: "SNCF", underground: true,
    headway: { peak: 5, offPeak: 7.5, night: 15 }, dwellSeconds: 25, hours: { from: "05:30", to: "00:30" },
    speedKmh: 45, capacity: 800, vehicleModel: "train",
  },
  // RATP surface bus lines serving central Paris
  {
    osmRoutes: ["bus"], ref: "38", id: "bus-38", name: "RATP Bus 38", mode: "bus",
    colour: "#008C5A", operator: "RATP",
    headway: { peak: 5, offPeak: 8 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 14, capacity: 95, vehicleModel: "ratp-bus",
  },
  {
    osmRoutes: ["bus"], ref: "42", id: "bus-42", name: "RATP Bus 42", mode: "bus",
    colour: "#FFBE00", operator: "RATP",
    headway: { peak: 7, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 14, capacity: 80, vehicleModel: "ratp-bus",
  },
  {
    osmRoutes: ["bus"], ref: "63", id: "bus-63", name: "RATP Bus 63", mode: "bus",
    colour: "#D2D200", operator: "RATP",
    headway: { peak: 7, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 14, capacity: 80, vehicleModel: "ratp-bus",
  },
  {
    osmRoutes: ["bus"], ref: "69", id: "bus-69", name: "RATP Bus 69", mode: "bus",
    colour: "#82C8E6", operator: "RATP",
    headway: { peak: 6, offPeak: 8 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 14, capacity: 80, vehicleModel: "ratp-bus",
  },
  {
    osmRoutes: ["bus"], ref: "72", id: "bus-72", name: "RATP Bus 72", mode: "bus",
    colour: "#EE1B29", operator: "RATP",
    headway: { peak: 6, offPeak: 8 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 14, capacity: 80, vehicleModel: "ratp-bus",
  },
  {
    osmRoutes: ["bus"], ref: "96", id: "bus-96", name: "RATP Bus 96", mode: "bus",
    colour: "#DFB03A", operator: "RATP",
    headway: { peak: 7, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
    speedKmh: 14, capacity: 80, vehicleModel: "ratp-bus",
  },
];
