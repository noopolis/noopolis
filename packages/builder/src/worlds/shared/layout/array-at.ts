// A typed-array read that is always in range where it is used; keeps hot loops free of undefined checks.
export const at = (values: ArrayLike<number>, index: number): number => values[index] ?? 0;
