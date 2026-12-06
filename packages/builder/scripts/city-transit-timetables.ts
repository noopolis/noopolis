// Researched operator timetable metadata per city for scripts/city-transit-bake.ts.
// Sources and service details are documented in docs/cities/<id>/transit.md.
import type { CityLineTimetable } from "./city-transit-timetable-types.ts";
import { PARIS_TIMETABLES } from "./city-transit-timetables-paris.ts";

export type { CityLineTimetable };

export const CITY_TIMETABLES: Readonly<Record<string, readonly CityLineTimetable[]>> = {
  berlin: [
    // S-Bahn Berlin Stadtbahn (elevated viaduct: Hauptbahnhof - Friedrichstrasse - Hackescher Markt - Alexanderplatz - Jannowitzbruecke)
    {
      osmRoutes: ["light_rail", "train"], ref: "S3", id: "s3", name: "S3 Stadtbahn", mode: "train",
      colour: "#055A99", operator: "S-Bahn Berlin",
      headway: { peak: 10, offPeak: 10, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
      speedKmh: 40, capacity: 400, vehicleModel: "sbahn-br481",
    },
    {
      osmRoutes: ["light_rail", "train"], ref: "S5", id: "s5", name: "S5 Stadtbahn", mode: "train",
      colour: "#F25721", operator: "S-Bahn Berlin",
      headway: { peak: 10, offPeak: 10, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
      speedKmh: 40, capacity: 400, vehicleModel: "sbahn-br481",
    },
    {
      osmRoutes: ["light_rail", "train"], ref: "S7", id: "s7", name: "S7 Stadtbahn", mode: "train",
      colour: "#8070B7", operator: "S-Bahn Berlin",
      headway: { peak: 10, offPeak: 10, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
      speedKmh: 40, capacity: 400, vehicleModel: "sbahn-br481",
    },
    {
      osmRoutes: ["light_rail", "train"], ref: "S9", id: "s9", name: "S9 Stadtbahn", mode: "train",
      colour: "#9A3052", operator: "S-Bahn Berlin",
      headway: { peak: 20, offPeak: 20, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
      speedKmh: 40, capacity: 400, vehicleModel: "sbahn-br481",
    },
    // S-Bahn Berlin Nord-Sued tunnel (Nordbahnhof - Oranienburger Strasse - Friedrichstrasse - Brandenburger Tor - Potsdamer Platz)
    {
      osmRoutes: ["light_rail", "train"], ref: "S1", id: "s1", name: "S1 Nord-Sued", mode: "train",
      colour: "#D474AE", operator: "S-Bahn Berlin", underground: true,
      headway: { peak: 10, offPeak: 10, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
      speedKmh: 38, capacity: 400, vehicleModel: "sbahn-br481",
    },
    {
      osmRoutes: ["light_rail", "train"], ref: "S2", id: "s2", name: "S2 Nord-Sued", mode: "train",
      colour: "#018A47", operator: "S-Bahn Berlin", underground: true,
      headway: { peak: 10, offPeak: 10, night: 20 }, dwellSeconds: 25, hours: { from: "04:30", to: "01:30" },
      speedKmh: 38, capacity: 400, vehicleModel: "sbahn-br481",
    },
    // BVG U-Bahn (underground rapid transit)
    {
      osmRoutes: ["subway"], ref: "U2", id: "u2", name: "U2 Mitte", mode: "subway",
      colour: "#DA421E", operator: "BVG", underground: true,
      headway: { peak: 4, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
      speedKmh: 32, capacity: 320, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["subway"], ref: "U5", id: "u5", name: "U5 Unter den Linden", mode: "subway",
      colour: "#7E5330", operator: "BVG", underground: true,
      headway: { peak: 5, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
      speedKmh: 34, capacity: 350, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["subway"], ref: "U6", id: "u6", name: "U6 Friedrichstrasse", mode: "subway",
      colour: "#8C6DAB", operator: "BVG", underground: true,
      headway: { peak: 4, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
      speedKmh: 32, capacity: 320, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["subway"], ref: "U8", id: "u8", name: "U8 Alexanderplatz", mode: "subway",
      colour: "#224F86", operator: "BVG", underground: true,
      headway: { peak: 5, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
      speedKmh: 32, capacity: 320, vehicleModel: "yellow-tram",
    },
    // BVG MetroTram (surface Flexity Berlin yellow trams)
    {
      osmRoutes: ["tram"], ref: "M1", id: "m1", name: "MetroTram M1", mode: "tram",
      colour: "#BE1414", operator: "BVG",
      headway: { peak: 5, offPeak: 10, night: 30 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
      speedKmh: 18, capacity: 180, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["tram"], ref: "M4", id: "m4", name: "MetroTram M4", mode: "tram",
      colour: "#BE1414", operator: "BVG",
      headway: { peak: 5, offPeak: 5, night: 30 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
      speedKmh: 18, capacity: 180, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["tram"], ref: "M5", id: "m5", name: "MetroTram M5", mode: "tram",
      colour: "#BE1414", operator: "BVG",
      headway: { peak: 10, offPeak: 10, night: 30 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
      speedKmh: 18, capacity: 180, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["tram"], ref: "M8", id: "m8", name: "MetroTram M8", mode: "tram",
      colour: "#BE1414", operator: "BVG",
      headway: { peak: 10, offPeak: 10, night: 30 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
      speedKmh: 18, capacity: 180, vehicleModel: "yellow-tram",
    },
    {
      osmRoutes: ["tram"], ref: "M10", id: "m10", name: "MetroTram M10", mode: "tram",
      colour: "#BE1414", operator: "BVG",
      headway: { peak: 5, offPeak: 5, night: 30 }, dwellSeconds: 20, hours: { from: "00:00", to: "23:59" },
      speedKmh: 18, capacity: 180, vehicleModel: "yellow-tram",
    },
    // BVG Bus (surface yellow double-decker / city buses)
    {
      osmRoutes: ["bus"], ref: "100", id: "bus-100", name: "Bus 100", mode: "bus",
      colour: "#95276E", operator: "BVG",
      headway: { peak: 5, offPeak: 7.5 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
      speedKmh: 16, capacity: 90, vehicleModel: "double-decker-bus",
    },
    {
      osmRoutes: ["bus"], ref: "120", id: "bus-120", name: "Bus 120", mode: "bus",
      colour: "#95276E", operator: "BVG",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
      speedKmh: 16, capacity: 75, vehicleModel: "double-decker-bus",
    },
    {
      osmRoutes: ["bus"], ref: "123", id: "bus-123", name: "Bus 123", mode: "bus",
      colour: "#95276E", operator: "BVG",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
      speedKmh: 16, capacity: 75, vehicleModel: "double-decker-bus",
    },
    {
      osmRoutes: ["bus"], ref: "200", id: "bus-200", name: "Bus 200", mode: "bus",
      colour: "#95276E", operator: "BVG",
      headway: { peak: 7.5, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
      speedKmh: 16, capacity: 90, vehicleModel: "double-decker-bus",
    },
    {
      osmRoutes: ["bus"], ref: "147", id: "bus-147", name: "Bus 147", mode: "bus",
      colour: "#95276E", operator: "BVG",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:00" },
      speedKmh: 16, capacity: 75, vehicleModel: "double-decker-bus",
    },
    {
      osmRoutes: ["bus"], ref: "245", id: "bus-245", name: "Bus 245", mode: "bus",
      colour: "#95276E", operator: "BVG",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
      speedKmh: 16, capacity: 75, vehicleModel: "double-decker-bus",
    },
  ],
  amsterdam: [
    // GVB Trams through Centrum, Dam, Negen Straatjes, Jordaan and Plantage
    {
      osmRoutes: ["tram"], ref: "2", id: "tram-2", name: "GVB Tram 2", mode: "tram",
      colour: "#FFBF00", operator: "GVB",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    {
      osmRoutes: ["tram"], ref: "4", id: "tram-4", name: "GVB Tram 4", mode: "tram",
      colour: "#FF0000", operator: "GVB",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    {
      osmRoutes: ["tram"], ref: "5", id: "tram-5", name: "GVB Tram 5", mode: "tram",
      colour: "#FF7F00", operator: "GVB",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    {
      osmRoutes: ["tram"], ref: "12", id: "tram-12", name: "GVB Tram 12", mode: "tram",
      colour: "#FF7F00", operator: "GVB",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    {
      osmRoutes: ["tram"], ref: "14", id: "tram-14", name: "GVB Tram 14", mode: "tram",
      colour: "#FF7F00", operator: "GVB",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    {
      osmRoutes: ["tram"], ref: "17", id: "tram-17", name: "GVB Tram 17", mode: "tram",
      colour: "#007FFF", operator: "GVB",
      headway: { peak: 7.5, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    {
      osmRoutes: ["tram"], ref: "19", id: "tram-19", name: "GVB Tram 19", mode: "tram",
      colour: "#FF7F00", operator: "GVB",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 16, capacity: 160, vehicleModel: "tram",
    },
    // GVB Metro (underground inside the Singelgracht)
    {
      osmRoutes: ["subway"], ref: "52", id: "m52", name: "Metro 52 Noord/Zuid", mode: "subway",
      colour: "#00ADEF", operator: "GVB", underground: true,
      headway: { peak: 6, offPeak: 6 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 34, capacity: 320, vehicleModel: "train",
    },
    {
      osmRoutes: ["subway"], ref: "53", id: "m53", name: "Metro 53 Oostlijn", mode: "subway",
      colour: "#FF0000", operator: "GVB", underground: true,
      headway: { peak: 7.5, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 32, capacity: 320, vehicleModel: "train",
    },
    {
      osmRoutes: ["subway"], ref: "54", id: "m54", name: "Metro 54 Oostlijn", mode: "subway",
      colour: "#FCFB05", operator: "GVB", underground: true,
      headway: { peak: 7.5, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 32, capacity: 320, vehicleModel: "train",
    },
    // GVB Bus serving Jordaan, Haarlemmerbuurt and Prins Hendrikkade
    {
      osmRoutes: ["bus"], ref: "18", id: "bus-18", name: "GVB Bus 18", mode: "bus",
      colour: "#005CA9", operator: "GVB",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 15, capacity: 75, vehicleModel: "bus",
    },
    {
      osmRoutes: ["bus"], ref: "22", id: "bus-22", name: "GVB Bus 22", mode: "bus",
      colour: "#005CA9", operator: "GVB",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 15, capacity: 75, vehicleModel: "bus",
    },
    {
      osmRoutes: ["bus"], ref: "42", id: "bus-42", name: "GVB Bus 42", mode: "bus",
      colour: "#005CA9", operator: "GVB",
      headway: { peak: 10, offPeak: 10 }, dwellSeconds: 20, hours: { from: "06:00", to: "00:30" },
      speedKmh: 15, capacity: 75, vehicleModel: "bus",
    },
  ],
  florence: [
    // GEST Tramvia Sirio lines serving Firenze Santa Maria Novella, Fortezza, Lavagnini and Belfiore
    {
      osmRoutes: ["tram"], ref: "T1", id: "t1", name: "Tramvia T1 Leonardo", mode: "tram",
      colour: "#254395", operator: "GEST",
      headway: { peak: 4, offPeak: 6, night: 15 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
      speedKmh: 20, capacity: 200, vehicleModel: "sirio-tram",
    },
    {
      osmRoutes: ["tram"], ref: "T2", id: "t2", name: "Tramvia T2 Vespucci", mode: "tram",
      colour: "#5D3988", operator: "GEST",
      headway: { peak: 4.5, offPeak: 6, night: 15 }, dwellSeconds: 20, hours: { from: "05:00", to: "00:30" },
      speedKmh: 20, capacity: 200, vehicleModel: "sirio-tram",
    },
    // Autolinee Toscane electric minibuses (Linee C) threading the historic ZTL centre and Oltrarno
    {
      osmRoutes: ["bus"], ref: "C1", id: "bus-c1", name: "Linea C1", mode: "bus",
      colour: "#838381", operator: "Autolinee Toscane",
      headway: { peak: 10, offPeak: 12 }, dwellSeconds: 18, hours: { from: "06:30", to: "20:30" },
      speedKmh: 14, capacity: 50, vehicleModel: "at-minibus",
    },
    {
      osmRoutes: ["bus"], ref: "C2", id: "bus-c2", name: "Linea C2", mode: "bus",
      colour: "#C9C77C", operator: "Autolinee Toscane",
      headway: { peak: 10, offPeak: 12 }, dwellSeconds: 18, hours: { from: "06:30", to: "20:30" },
      speedKmh: 14, capacity: 50, vehicleModel: "at-minibus",
    },
    {
      osmRoutes: ["bus"], ref: "C3", id: "bus-c3", name: "Linea C3", mode: "bus",
      colour: "#943F17", operator: "Autolinee Toscane",
      headway: { peak: 12, offPeak: 15 }, dwellSeconds: 18, hours: { from: "06:45", to: "20:30" },
      speedKmh: 14, capacity: 50, vehicleModel: "at-minibus",
    },
    {
      osmRoutes: ["bus"], ref: "C4", id: "bus-c4", name: "Linea C4", mode: "bus",
      colour: "#EC6508", operator: "Autolinee Toscane",
      headway: { peak: 12, offPeak: 15 }, dwellSeconds: 18, hours: { from: "06:45", to: "20:30" },
      speedKmh: 14, capacity: 50, vehicleModel: "at-minibus",
    },
    // Autolinee Toscane main urban bus lines linking SMN, San Marco, Duomo, Santa Croce and Oltrarno
    {
      osmRoutes: ["bus"], ref: "6", id: "bus-6", name: "Linea 6", mode: "bus",
      colour: "#D70E2D", operator: "Autolinee Toscane",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
      speedKmh: 16, capacity: 75, vehicleModel: "at-bus",
    },
    {
      osmRoutes: ["bus"], ref: "11", id: "bus-11", name: "Linea 11", mode: "bus",
      colour: "#FFD709", operator: "Autolinee Toscane",
      headway: { peak: 10, offPeak: 12 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
      speedKmh: 16, capacity: 75, vehicleModel: "at-bus",
    },
    {
      osmRoutes: ["bus"], ref: "14", id: "bus-14", name: "Linea 14", mode: "bus",
      colour: "#515C2D", operator: "Autolinee Toscane",
      headway: { peak: 8, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
      speedKmh: 16, capacity: 75, vehicleModel: "at-bus",
    },
    {
      osmRoutes: ["bus"], ref: "23", id: "bus-23", name: "Linea 23", mode: "bus",
      colour: "#CED956", operator: "Autolinee Toscane",
      headway: { peak: 7, offPeak: 10 }, dwellSeconds: 20, hours: { from: "05:30", to: "00:30" },
      speedKmh: 16, capacity: 85, vehicleModel: "at-bus",
    },
  ],
  paris: PARIS_TIMETABLES,
  tokyo: [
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
  ],
};
