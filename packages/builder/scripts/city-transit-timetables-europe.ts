// Researched operator timetable metadata for European cities (Berlin, Amsterdam, Florence).
// Sources and service details are documented in docs/cities/<id>/transit.md.
import type { CityLineTimetable, UndergroundStationSpec } from "./city-transit-timetable-types.ts";

// Pilot underground station for Berlin: U Alexanderplatz (busiest U-Bahn hub in Berlin, ~150k U-Bahn pax/day).
// Real depths and dimensions from BVG architectural/engineering docs & OpenStreetMap level/platform mapping:
// - Verteilerebene (mezzanine): -4.0 m (level -1), proof-of-payment (no turnstiles)
// - U2 (Kleinprofil, 1913, Alfred Grenander): -5.5 m, 103 m island platform, 2.30 m car width
// - U8 (Großprofil, 1930, Alfred Grenander): -8.5 m, 121.0 m island platform (OSM way/48012113, level -3), 2.65 m car width
// - U5 (Großprofil, 1930, Alfred Grenander): -12.5 m, twin 121.4 m / 121.6 m island platforms (OSM way/194973329 & way/199425786, level -5), 2.65 m car width
export const BERLIN_UNDERGROUND_STATIONS: readonly UndergroundStationSpec[] = [
  {
    id: "alexanderplatz",
    hubKey: "alexanderplatz",
    name: "U Alexanderplatz",
    mezzanineDepthMetres: 4.0,
    hasTurnstiles: false,
    signAccent: "#005aa0",
    signLabel: "U",
    entranceRadiusUnits: 70,
    primaryPlatformId: "u5-north",
    platforms: [
      {
        id: "u2",
        lineId: "u2",
        profile: "small",
        depthMetres: 5.5,
        lengthMetres: 103.0,
        widthMetres: 13.5,
        carWidthMetres: 2.30,
        carCount: 6,
        island: true,
        trackOffsetMetres: 8.1,
        tileColour: "#8fa699",
      },
      {
        id: "u8",
        lineId: "u8",
        profile: "large",
        osmPlatformWayId: 48012113,
        depthMetres: 8.5,
        lengthMetres: 121.0,
        widthMetres: 13.5,
        carWidthMetres: 2.65,
        carCount: 6,
        island: true,
        trackOffsetMetres: 8.3,
        tileColour: "#4d8b83",
      },
      {
        id: "u5-north",
        lineId: "u5",
        profile: "large",
        osmPlatformWayId: 194973329,
        depthMetres: 12.5,
        lengthMetres: 121.4,
        widthMetres: 10.5,
        carWidthMetres: 2.65,
        carCount: 6,
        island: true,
        trackOffsetMetres: 6.8,
        tileColour: "#4d8b83",
      },
      {
        id: "u5-south",
        lineId: "u5",
        profile: "large",
        osmPlatformWayId: 199425786,
        depthMetres: 12.5,
        lengthMetres: 121.6,
        widthMetres: 10.5,
        carWidthMetres: 2.65,
        carCount: 6,
        island: true,
        trackOffsetMetres: 6.8,
        tileColour: "#4d8b83",
      },
    ],
  },
];

export const BERLIN_TIMETABLES: readonly CityLineTimetable[] = [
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
  // BVG U-Bahn (underground rapid transit: U2 Kleinprofil 2.30 m, U5/U6/U8 Großprofil 2.65 m)
  {
    osmRoutes: ["subway"], ref: "U2", id: "u2", name: "U2 Mitte", mode: "subway",
    colour: "#DA421E", operator: "BVG", underground: true,
    headway: { peak: 4, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
    speedKmh: 32, capacity: 320, vehicleModel: "metro-small",
  },
  {
    osmRoutes: ["subway"], ref: "U5", id: "u5", name: "U5 Unter den Linden", mode: "subway",
    colour: "#7E5330", operator: "BVG", underground: true,
    headway: { peak: 5, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
    speedKmh: 34, capacity: 350, vehicleModel: "metro-large",
  },
  {
    osmRoutes: ["subway"], ref: "U6", id: "u6", name: "U6 Friedrichstrasse", mode: "subway",
    colour: "#8C6DAB", operator: "BVG", underground: true,
    headway: { peak: 4, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
    speedKmh: 32, capacity: 320, vehicleModel: "metro-large",
  },
  {
    osmRoutes: ["subway"], ref: "U8", id: "u8", name: "U8 Alexanderplatz", mode: "subway",
    colour: "#224F86", operator: "BVG", underground: true,
    headway: { peak: 5, offPeak: 5, night: 15 }, dwellSeconds: 20, hours: { from: "04:30", to: "01:00" },
    speedKmh: 32, capacity: 320, vehicleModel: "metro-large",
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
];

export const AMSTERDAM_TIMETABLES: readonly CityLineTimetable[] = [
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
];

export const FLORENCE_TIMETABLES: readonly CityLineTimetable[] = [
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
];
