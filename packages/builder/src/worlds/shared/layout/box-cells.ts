// Items filed by the grid cells their boxes touch, so a point looks at the few whose box may hold it instead of all.
const NONE: readonly never[] = [];
const cellKey = (i: number, j: number): number => (i + 32768) * 65536 + (j + 32768);

/** The items whose box ([left, right, near, far]) touches the cell of a point; `cell` is the cell's side. */
export function boxCells<T>(items: readonly T[], box: (item: T) => readonly number[], cell: number): (x: number, z: number) => readonly T[] {
  const cells = boxCellIndex(box, cell);
  for (const item of items) cells.add(item);
  return cells.at;
}

/** Populate the same grid in batches when a city has thousands of obstacles. */
export function boxCellIndex<T>(box: (item: T) => readonly number[], cell: number) {
  const cells = new Map<number, T[]>();
  const add = (item: T): void => {
    const [l, r, n, f] = box(item) as [number, number, number, number];
    for (let i = Math.floor(l / cell); i <= Math.floor(r / cell); i++)
      for (let j = Math.floor(n / cell); j <= Math.floor(f / cell); j++) {
        const list = cells.get(cellKey(i, j));
        if (list) list.push(item);
        else cells.set(cellKey(i, j), [item]);
      }
  };
  const at = (x: number, z: number): readonly T[] => cells.get(cellKey(Math.floor(x / cell), Math.floor(z / cell))) ?? NONE;
  return { add, at };
}
