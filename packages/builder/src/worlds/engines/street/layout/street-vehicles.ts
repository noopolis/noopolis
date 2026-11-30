// @ts-nocheck
const privateModes = new Map([["car", "drive"], ["cart", "cart"]]);
const bodyPose = at => Array.isArray(at) && at.length === 4 && at.every(Number.isFinite);

// New runs provide the physical pose. Older route-only runs use their driver's
// recorded trip and the same curb and walking path as the street scene.
export function streetFleet(router, locate, scale) {
  const legacyBays = new Map(), reserved = new Set();
  function bay(car, place, assigned) {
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
  function prepare(observation) {
    const cars = new Map();
    for (const car of observation || []) {
      if (!car?.id || !car.driver || !privateModes.has(car.mode) || car.offstage || cars.has(car.id)) continue;
      const start = car.place || car.from;
      if (!start || locate(start, car.driver).offstage || (car.to && locate(car.to, car.driver).offstage)) continue;
      if (bodyPose(car.at)) cars.set(car.id, car);
      else {
        const origin = bay(car, car.place || car.from, car.parking || car.fromParking);
        const destination = car.to && bay(car, car.to, car.toParking);
        if (origin && (car.place || destination)) cars.set(car.id, { ...car, origin, destination,
          fromParking: origin.id, toParking: destination?.id });
      }
    }
    return cars;
  }
  function poses(cars, residents) {
    const result = [];
    for (const car of cars.values()) {
      const driver = residents.get(car.driver);
      const mode = privateModes.get(car.mode);
      const parkingPlace = car.place || driver?.parkingPlace ||
        (car.progress === 0 ? car.from : car.progress === 1 ? car.to : undefined);
      const parked = !!parkingPlace;
      const slot = parkingPlace === car.to && !car.place ? car.destination : car.origin;
      const physical = bodyPose(car.at) ? { at: car.at.slice(0, 3), heading: car.at[3] }
        : parked ? slot : driver?.mode === mode ? driver : null;
      if (!physical) continue;
      result.push({ id: car.id, vehicleId: car.id, driver: car.driver, mode, scale, parked, parkingPlace,
        waiting: !!car.waiting, navigation: car.navigation, from: car.from, to: car.to, at: physical.at, heading: physical.heading });
    }
    return result;
  }
  return { prepare, poses };
}
