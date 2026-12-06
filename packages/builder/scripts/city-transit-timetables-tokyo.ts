// Researched operator timetable metadata for Tokyo (JR East, Tokyo Metro, Toei Subway).
// Sources and service details are documented in docs/cities/tokyo/transit.md.
import type { CityLineTimetable } from "./city-transit-timetable-types.ts";

export const TOKYO_TIMETABLES: readonly CityLineTimetable[] = [
  // JR East elevated viaduct lines through Tokyo Station, Yurakucho, Kanda, Akihabara and Ochanomizu
  {
    osmRoutes: ["train"], ref: "JY", id: "jr-jy", name: "JR Yamanote Line", mode: "train",
    colour: "#80C241", operator: "JR East",
    headway: { peak: 3, offPeak: 4, night: 8 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:00" },
    speedKmh: 38, capacity: 450, vehicleModel: "jr-e235",
  },
  {
    osmRoutes: ["train"], ref: "JK", id: "jr-jk", name: "JR Keihin-Tohoku Line", mode: "train",
    colour: "#00B2E5", operator: "JR East",
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:00" },
    speedKmh: 40, capacity: 450, vehicleModel: "jr-e233-kt",
  },
  {
    osmRoutes: ["train"], ref: "JC", id: "jr-jc", name: "JR Chuo Rapid Line", mode: "train",
    colour: "#EB5C01", operator: "JR East",
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 25, hours: { from: "04:30", to: "00:45" },
    speedKmh: 42, capacity: 450, vehicleModel: "jr-e233",
  },
  {
    osmRoutes: ["train"], ref: "JB", id: "jr-jb", name: "JR Chuo-Sobu Line", mode: "train",
    colour: "#FFD400", operator: "JR East",
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 25, hours: { from: "04:30", to: "00:45" },
    speedKmh: 36, capacity: 450, vehicleModel: "jr-e231-sobu",
  },
  {
    osmRoutes: ["train"], ref: "JO", id: "jr-jo", name: "JR Sobu Rapid / Yokosuka Line", mode: "train",
    colour: "#0070B9", operator: "JR East", underground: true,
    headway: { peak: 5, offPeak: 8, night: 15 }, dwellSeconds: 30, hours: { from: "04:45", to: "00:30" },
    speedKmh: 45, capacity: 450, vehicleModel: "train",
  },
  // Tokyo Metro underground lines in Chiyoda and Chuo
  {
    osmRoutes: ["subway"], ref: "G", id: "metro-g", name: "Tokyo Metro Ginza Line", mode: "subway",
    colour: "#FF9500", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 5, night: 8 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 32, capacity: 360, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "M", id: "metro-m", name: "Tokyo Metro Marunouchi Line", mode: "subway",
    colour: "#F62E36", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 4, night: 8 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 34, capacity: 360, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "H", id: "metro-h", name: "Tokyo Metro Hibiya Line", mode: "subway",
    colour: "#B5B5AC", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 34, capacity: 380, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "T", id: "metro-t", name: "Tokyo Metro Tozai Line", mode: "subway",
    colour: "#009BBF", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 38, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "C", id: "metro-c", name: "Tokyo Metro Chiyoda Line", mode: "subway",
    colour: "#00A650", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 36, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "Y", id: "metro-y", name: "Tokyo Metro Yurakucho Line", mode: "subway",
    colour: "#C1A470", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 36, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "Z", id: "metro-z", name: "Tokyo Metro Hanzomon Line", mode: "subway",
    colour: "#8F76D6", operator: "Tokyo Metro", underground: true,
    headway: { peak: 3, offPeak: 5, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 36, capacity: 420, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "N", id: "metro-n", name: "Tokyo Metro Namboku Line", mode: "subway",
    colour: "#00AC9B", operator: "Tokyo Metro", underground: true,
    headway: { peak: 4, offPeak: 6, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 36, capacity: 360, vehicleModel: "train",
  },
  // Toei Subway underground lines in Chiyoda and Chuo
  {
    osmRoutes: ["subway"], ref: "A", id: "toei-a", name: "Toei Asakusa Line", mode: "subway",
    colour: "#E85298", operator: "Toei", underground: true,
    headway: { peak: 4, offPeak: 6, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 36, capacity: 380, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "I", id: "toei-i", name: "Toei Mita Line", mode: "subway",
    colour: "#0079C2", operator: "Toei", underground: true,
    headway: { peak: 4, offPeak: 6, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 36, capacity: 360, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "S", id: "toei-s", name: "Toei Shinjuku Line", mode: "subway",
    colour: "#6CBB5A", operator: "Toei", underground: true,
    headway: { peak: 4, offPeak: 6, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 38, capacity: 400, vehicleModel: "train",
  },
  {
    osmRoutes: ["subway"], ref: "E", id: "toei-e", name: "Toei Oedo Line", mode: "subway",
    colour: "#B6007A", operator: "Toei", underground: true,
    headway: { peak: 4, offPeak: 6, night: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
    speedKmh: 34, capacity: 320, vehicleModel: "train",
  },
];
