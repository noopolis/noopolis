export interface ParkingBay { id: string; at: number[]; heading: number; [key: string]: unknown }

export interface FleetCar {
  id: string;
  driver: string;
  mode: string;
  offstage?: boolean;
  place?: string;
  from?: string;
  to?: string;
  at?: number[];
  parking?: string;
  fromParking?: string | undefined;
  toParking?: string | undefined;
  progress?: number;
  waiting?: boolean;
  navigation?: unknown;
  origin?: ParkingBay | null | undefined;
  destination?: ParkingBay | null | undefined;
  [key: string]: unknown;
}

interface FleetResident { parkingPlace?: string; mode?: string; at: number[]; heading: number }

interface FleetRouter {
  parkingSpaces: (site: string) => ParkingBay[];
  parking: (site: string, vehicleId: string, reserved: Set<string>) => ParkingBay | null | undefined;
}

type Locate = (place: string, actor: string) => { siteId?: string; offstage?: boolean };

const privateModes = new Map([["car", "drive"], ["cart", "cart"], ["bicycle", "cycle"]]);
const bodyPose = (at: unknown): at is number[] => Array.isArray(at) && at.length === 4 && at.every(Number.isFinite);

// New runs provide the physical pose. Older route-only runs use their driver's
// recorded trip and the same curb and walking path as the street scene.
export function streetFleet(router: FleetRouter, locate: Locate, scale: number) {
  const legacyBays = new Map<string, ParkingBay | null | undefined>(), reserved = new Set<string>();
  function bay(car: FleetCar, place: string | undefined, assigned?: string): ParkingBay | null | undefined {
    const site = place && locate(place, car.driver).siteId;
    if (!site) return null;
    if (assigned) return router.parkingSpaces(site).find(slot => slot.id === assigned);
    const key = JSON.stringify([car.id, site]);
    if (!legacyBays.has(key)) {
      const slot = router.parking(site, car.id, reserved);
      if (slot) reserved.add(slot.id);
      legacyBays.set(key, slot);
    }
    return legacyBays.get(key);
  }
  function prepare(observation?: FleetCar[]) {
    const cars = new Map<string, FleetCar>();
    for (const car of observation || []) {
      if (!car?.id || !car.driver || !privateModes.has(car.mode) || car.offstage || cars.has(car.id)) continue;
      const start = car.place || car.from;
      if (!start || locate(start, car.driver).offstage || (car.to && locate(car.to, car.driver).offstage)) continue;
      if (bodyPose(car.at)) cars.set(car.id, car);
      else {
        const origin = bay(car, car.place || car.from, car.parking || car.fromParking);
        const destination = car.to ? bay(car, car.to, car.toParking) : undefined;
        if (origin && (car.place || destination)) cars.set(car.id, { ...car, origin, destination,
          fromParking: origin.id, toParking: destination?.id });
      }
    }
    return cars;
  }
  function poses(cars: Map<string, FleetCar>, residents: Map<string, FleetResident>) {
    const result = [];
    for (const car of cars.values()) {
      const driver = residents.get(car.driver);
      const mode = privateModes.get(car.mode);
      const parkingPlace = car.place || driver?.parkingPlace ||
        (car.progress === 0 ? car.from : car.progress === 1 ? car.to : undefined);
      const parked = !!parkingPlace;
      const slot = parkingPlace === car.to && !car.place ? car.destination : car.origin;
      const physical = bodyPose(car.at) ? { at: car.at.slice(0, 3), heading: car.at[3]! }
        : parked ? slot : driver?.mode === mode ? driver : null;
      if (!physical) continue;
      result.push({ id: car.id, vehicleId: car.id, driver: car.driver, mode, scale, parked, parkingPlace,
        waiting: !!car.waiting, navigation: car.navigation, from: car.from, to: car.to, at: physical.at, heading: physical.heading });
    }
    return result;
  }
  return { prepare, poses };
}
