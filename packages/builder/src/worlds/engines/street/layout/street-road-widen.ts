interface Driven { readonly x: number; readonly z: number; readonly hidden: boolean }

/**
 * Joins a new run-in for a wider area to the cars already driven while the clock stands still: on the ground driven
 * before stand the cars from before, exactly as they were and no others, and the new ones fill the ground around it.
 */
export function joinRuns<T extends Driven>(
  cars: Map<string, T>, before: ReadonlyMap<string, T>, [x0, x1, z0, z1]: readonly [number, number, number, number],
  remove: (car: T) => void, add: (car: T) => void, hits: (car: T) => boolean,
): void {
  const known = (car: T | undefined): boolean => !!car && !car.hidden && car.x >= x0 && car.x <= x1 && car.z >= z0 && car.z <= z1;
  for (const [id, car] of cars) if (known(car) || known(before.get(id))) { remove(car); cars.delete(id); }
  for (const [id, car] of before) if (known(car)) { cars.set(id, car); add(car); }
  for (const [id, car] of cars) if (before.get(id) !== car && !car.hidden && hits(car)) { remove(car); cars.delete(id); }
}
