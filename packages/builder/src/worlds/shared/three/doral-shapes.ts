// The simple bodies of the real Doral, point for point those of three.js. Every city shares the one file of that library, so
// a body that only Doral takes from it would load with all of them.
import { BufferAttribute, BufferGeometry, Float32BufferAttribute } from "three";

type Corner = readonly [x: number, y: number, z: number];

function shapeOf(places: number[], normals: number[], uvs: number[], index?: number[]): BufferGeometry {
  const g = new BufferGeometry();
  if (index) g.setIndex(index);
  g.setAttribute("position", new Float32BufferAttribute(places, 3));
  g.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  return g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
}

/** A ball of `across` by `high` fields. */
export function ball(radius: number, across: number, high: number): BufferGeometry {
  const places: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let j = 0; j <= high; j++) {
    const v = j / high, y = radius * Math.cos(v * Math.PI), ring = Math.sqrt(radius * radius - y * y), pole = j === 0 ? .5 : j === high ? -.5 : 0;
    for (let i = 0; i <= across; i++) {
      const u = i / across, x = -ring * Math.cos(u * Math.PI * 2), z = ring * Math.sin(u * Math.PI * 2);
      places.push(x, y, z);
      normals.push(x / radius, y / radius, z / radius);
      uvs.push(u + pole / across, 1 - v);
      if (j === high || i === across) continue;
      const b = j * (across + 1) + i, a = b + 1, c = b + across + 1, d = c + 1;
      if (j) index.push(a, b, d);
      if (j < high - 1) index.push(b, c, d);
    }
  }
  return shapeOf(places, normals, uvs, index);
}

/** The side of a round post, open above and below. */
export function post(top: number, foot: number, high: number, sides: number): BufferGeometry {
  const places: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  const slope = (foot - top) / high, long = Math.hypot(1, slope);
  for (let j = 0; j < 2; j++) for (let i = 0; i <= sides; i++) {
    const a = i / sides * Math.PI * 2, r = j ? foot : top;
    places.push(r * Math.sin(a), high / 2 - j * high, r * Math.cos(a));
    normals.push(Math.sin(a) / long, slope / long, Math.cos(a) / long);
    uvs.push(i / sides, 1 - j);
    if (j || i === sides) continue;
    const b = i + sides + 1;
    index.push(i, b, i + 1, b, b + 1, i + 1);
  }
  return shapeOf(places, normals, uvs, index);
}

/** A flat ring in x and y. */
export function flatRing(inner: number, outer: number, sides: number): BufferGeometry {
  const places: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
  for (const r of [inner, outer]) for (let i = 0; i <= sides; i++) {
    const a = i / sides * Math.PI * 2, x = r * Math.cos(a), y = r * Math.sin(a);
    places.push(x, y, 0);
    normals.push(0, 0, 1);
    uvs.push((x / outer + 1) / 2, (y / outer + 1) / 2);
  }
  for (let i = 0; i < sides; i++) index.push(i, i + sides + 1, i + 1, i + sides + 1, i + sides + 2, i + 1);
  return shapeOf(places, normals, uvs, index);
}

const G = (1 + Math.sqrt(5)) / 2;
const GEM: readonly Corner[] = [[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]];
const FACES = [
  0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
  3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
];
/** A ball of twenty faces, or eighty when `fine`; places only, three to a face. */
export function gem(radius: number, fine: boolean): BufferGeometry {
  const places: number[] = [];
  const put = (...corners: readonly Corner[]): void => { for (const [x, y, z] of corners) { const k = radius / Math.hypot(x, y, z); places.push(x * k, y * k, z * k); } };
  const mid = (p: Corner, q: Corner): Corner => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  for (let i = 0; i < FACES.length; i += 3) {
    const a = GEM[FACES[i]!]!, b = GEM[FACES[i + 1]!]!, c = GEM[FACES[i + 2]!]!, ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    if (fine) put(ab, ca, a, ab, bc, ca, b, bc, ab, bc, c, ca);
    else put(b, c, a);
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(places, 3));
}

/** Bodies with the same attributes as one. */
export function joined(parts: readonly BufferGeometry[]): BufferGeometry {
  const all = new BufferGeometry(), first = parts[0]!;
  for (const [name, { itemSize, normalized, array }] of Object.entries(first.attributes)) {
    const arrays = parts.map((part) => part.getAttribute(name).array), Kind = array.constructor as new (n: number) => Float32Array;
    const data = new Kind(arrays.reduce((n, a) => n + a.length, 0));
    let at = 0;
    for (const a of arrays) { data.set(a, at); at += a.length; }
    all.setAttribute(name, new BufferAttribute(data, itemSize, normalized));
  }
  if (first.index) {
    let from = 0;
    all.setIndex(parts.flatMap((part) => {
      const own = Array.from(part.index!.array, (i) => i + from);
      from += part.getAttribute("position").count;
      return own;
    }));
  }
  return all;
}
