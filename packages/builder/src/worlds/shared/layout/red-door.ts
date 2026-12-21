// The red-light window door in a ground-floor bay, in units over the building's floor: a step up from the pavement to
// just under the ground storey's head, and its half width by the bay's. The facade shader draws its glass and neon frame
// (three/facade-shader.ts); the street engine builds the small room behind it.
export const RED_DOOR = { sill: 0.08, head: 1.42 } as const;
export const RED_DOOR_HALF = { most: 0.36, share: 0.42 } as const;
export const redDoorHalf = (bay: number): number => Math.min(RED_DOOR_HALF.most, RED_DOOR_HALF.share * bay);
