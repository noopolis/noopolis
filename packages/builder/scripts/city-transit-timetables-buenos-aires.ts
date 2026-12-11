// Almagro, Buenos Aires: Subte line A under Rivadavia and the colectivo lines that run the barrio's avenues, as
// OpenStreetMap maps them. Line B (one station, Medrano, inside the map) and the Sarmiento railway (no station inside)
// are left out. Headways are the operators' published pre-2020 frequencies (docs/cities/buenos-aires-almagro/transit.md).
import type { CityLineTimetable } from "./city-transit-timetable-types.ts";

const colectivo = (ref: string, name: string, colour: string, operator: string, headway: CityLineTimetable["headway"]): CityLineTimetable => ({
  osmRoutes: ["bus"], ref, id: "bus-" + ref.toLowerCase(), name, mode: "bus", colour, operator, headway,
  dwellSeconds: 20, hours: { from: "00:00", to: "23:59" }, speedKmh: 14, capacity: 70, vehicleModel: "bus",
});

export const BUENOS_AIRES_ALMAGRO_TIMETABLES: readonly CityLineTimetable[] = [
  {
    osmRoutes: ["subway"], ref: "A", id: "subte-a", name: "Línea A", mode: "subway", colour: "#1CA4CB",
    operator: "Metrovías", underground: true, headway: { peak: 3, offPeak: 5 }, dwellSeconds: 20,
    hours: { from: "05:30", to: "23:30" }, speedKmh: 30, capacity: 900, vehicleModel: "metro-large",
  },
  colectivo("2", "Línea 2", "#C8202F", "Transportes Veintidós de Septiembre", { peak: 6, offPeak: 10, night: 20 }),
  colectivo("26", "Línea 26", "#1F4E9A", "Nuevos Rumbos", { peak: 5, offPeak: 8, night: 20 }),
  colectivo("86R3", "Línea 86", "#1F4E9A", "Vecinal Ideal", { peak: 5, offPeak: 8, night: 15 }),
  colectivo("132F", "Línea 132", "#1F4E9A", "Nuevos Rumbos", { peak: 4, offPeak: 7, night: 15 }),
  colectivo("146", "Línea 146", "#007DC5", "Rocaraza", { peak: 5, offPeak: 8, night: 20 }),
  colectivo("168", "Línea 168", "#C8202F", "Expreso San Isidro", { peak: 5, offPeak: 8, night: 20 }),
  colectivo("24-1", "Línea 24", "#2E8540", "Transporte Automotor de Pasajeros", { peak: 6, offPeak: 10, night: 25 }),
  colectivo("19", "Línea 19", "#C8202F", "ERSA", { peak: 6, offPeak: 10, night: 25 }),
];
