// A library body as its corners and triangles, and the separate pieces it is made of.
type Sampled = { readonly count: number; getX(i: number): number; getY(i: number): number };
export interface FaceMesh {
  readonly places: ArrayLike<number>; readonly uv: Sampled; readonly index: ArrayLike<number>;
  /** 0 the solid body, 4 an eye; the rest is lashes, glasses and hair. */
  kind(i: number): number;
}

/** The corners of each separate piece of a body, joined where corners share a place; only the triangles that `takes` wants. */
export function piecesOf({ places, index }: FaceMesh, takes: (a: number, b: number, c: number) => boolean): number[][] {
  const piece = new Map<string, string>(), key = (i: number) => `${places[i * 3]},${places[i * 3 + 1]},${places[i * 3 + 2]}`;
  const root = (k: string): string => { let at = k; while (piece.get(at) !== at) at = piece.get(at)!; piece.set(k, at); return at; };
  const corners: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const three = [index[t]!, index[t + 1]!, index[t + 2]!] as const;
    if (!takes(...three)) continue;
    corners.push(...three);
    for (const i of three) if (!piece.has(key(i))) piece.set(key(i), key(i));
    const top = root(key(three[0]));
    for (const i of three) piece.set(root(key(i)), top);
  }
  const pieces = new Map<string, number[]>();
  for (const i of corners) { const k = root(key(i)), list = pieces.get(k); if (list) list.push(i); else pieces.set(k, [i]); }
  return [...pieces.values()];
}
