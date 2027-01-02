// Metres in the built-in grocery layout. The sound and movement paths
// share these positions. Unknown sections have no implied coordinates.
export const GROCERY_XY = {
  entrance: [13, 8], produce: [0, 0], "dairy cold case": [6, 0],
  "aisle 1": [0, 6], "aisle 2": [6, 6], bakery: [12, 0], checkout: [12, 6],
} as const;

// Reference pace for ordinary indoor walking, in line with city defaults.
// It describes the model and is not a limit on what a human can do.
export const GROCERY_WALK_MPS = 1.34;

export type GroceryPoint = readonly [number, number];
export function groceryPoint(section: string): GroceryPoint | undefined {
  const label = section.toLowerCase().trim();
  return Object.hasOwn(GROCERY_XY, label) ? GROCERY_XY[label as keyof typeof GROCERY_XY] : undefined;
}

export function groceryWalk(from: GroceryPoint, to: GroceryPoint) {
  const metres = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return { metres, seconds: Math.ceil(metres / GROCERY_WALK_MPS) };
}
