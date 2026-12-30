// Boxes of vehicles on the ground: where they are, whether two overlap and how far one is behind the other.
export type RoadSpot = readonly [x: number, y: number, z: number, heading: number];

export interface GridBody {
  readonly x: number; readonly z: number; readonly prevX: number; readonly prevZ: number;
  readonly cos: number; readonly sin: number; readonly prevCos: number; readonly prevSin: number;
  readonly long: number; readonly wide: number; readonly speed: number; readonly hidden: boolean;
  readonly turn: number; readonly passable: boolean; readonly at: number; readonly incident?: boolean | undefined;
}
/** Only the two cars of the same crash may touch; a lifted wreck stands vertically clear on its flatbed. */
export function isCrashTouch(
  a: { readonly damage?: { readonly crashId?: number | undefined } | undefined; readonly tow?: { readonly kind?: string } | undefined; readonly at?: readonly number[] | undefined },
  b: { readonly damage?: { readonly crashId?: number | undefined } | undefined; readonly tow?: { readonly kind?: string } | undefined; readonly at?: readonly number[] | undefined },
): boolean {
  if (a.damage?.crashId !== undefined && a.damage.crashId === b.damage?.crashId) return true;
  const carry = (a.tow?.kind === "flatbed" && Boolean(b.damage)) || (b.tow?.kind === "flatbed" && Boolean(a.damage));
  return carry && Boolean(a.at && b.at && Math.abs((a.at[1] ?? 0) - (b.at[1] ?? 0)) >= 0.39);
}
/** Room a car that has long waited at a street's end asks for in the lane it joins: who comes behind lets it in. */
export interface Claim { x: number; z: number; cos: number; sin: number; long: number; wide: number; at: number }

export function hashId(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Exact 2D SAT overlap depth (world units) between two oriented boxes with half-extents (al, aw) and (bl, bw). */
export function boxOverlap(
  ax: number, az: number, ac: number, as: number, al: number, aw: number,
  bx: number, bz: number, bc: number, bs: number, bl: number, bw: number, pad = 0,
): number {
  const dx = bx - ax, dz = bz - az, reach = al + aw + bl + bw + pad;
  if (Math.abs(dx) > reach || Math.abs(dz) > reach) return 0;
  const c = Math.abs(ac * bc + as * bs), s = Math.abs(as * bc - ac * bs);
  return Math.max(0, Math.min(
    al + bl * c + bw * s + pad - Math.abs(dx * ac + dz * as),
    aw + bw * c + bl * s + pad - Math.abs(dx * as - dz * ac),
    bl + al * c + aw * s + pad - Math.abs(dx * bc + dz * bs),
    bw + aw * c + al * s + pad - Math.abs(dx * bs - dz * bc),
  ));
}

/** A vehicle's place and direction, moved sideways from its line and turned a little while it moves over. */
export const poseAt = (spot: RoadSpot, swerve: number, dSwerve = 0, way = 0): [number, number, number, number, number] => {
  const [bx, , bz, bh] = spot, bc = Math.cos(bh), bs = Math.sin(bh);
  const h = bh + (Math.abs(dSwerve) > 1e-5 && way > 1e-4 ? Math.max(-.05, Math.min(.05, Math.atan2(dSwerve, Math.max(way, .8)))) : 0);
  return [bx - bs * swerve, bz + bc * swerve, Math.cos(h), Math.sin(h), h];
};

/** Free length between the front of a box and another one in its way, Infinity when that one is not in its way. */
export const gapTo = (x: number, z: number, c: number, s: number, long: number, wide: number, other: Pick<GridBody, "x" | "z" | "cos" | "sin" | "long" | "wide">, side: number): number => {
  const dx = other.x - x, dz = other.z - z, along = dx * c + dz * s;
  if (along <= 0) return Infinity;
  const across = Math.abs(-dx * s + dz * c), cos = Math.abs(c * other.cos + s * other.sin), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  return across > wide + other.long * sin + other.wide * cos + side ? Infinity : along - long - other.long * cos - other.wide * sin;
};

/** A vehicle that is parked, and a cyclist. */
export const standing = (o: GridBody): boolean => o.turn === -1 && o.speed === 0;
export const isCyclist = (o: GridBody): boolean => o.turn === -2 && o.passable;

/** Whether a vehicle that keeps to its line passes a body with room to spare: beside a bend a parked one can stand straight ahead and still be clear of the lane. */
export const besideLane = (ahead: (way: number) => RoadSpot, car: Pick<GridBody, "long" | "wide">, o: GridBody, reach: number, pad: number): boolean => {
  for (let way = 0; way <= reach; way += reach / 18) {
    const [x, z, c, s] = poseAt(ahead(way), 0);
    if (boxOverlap(x, z, c, s, car.long, car.wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, pad) > 0) return false;
  }
  return true;
};

/** How far a vehicle may go before a bend while cyclists come round it on the vehicle's own line, Infinity when none do or it is in the bend already. */
export const roomToBend = (ahead: (way: number) => RoadSpot, car: Pick<GridBody, "long" | "wide">, near: readonly GridBody[], metre: number, closer: number): number => {
  const from = ahead(0)[3], turned = (way: number): boolean => Math.cos(ahead(way)[3] - from) < .97;
  let bend = 1;
  while (bend < 12 && !turned(bend * metre)) bend++;
  if (bend === 1 || bend === 12) return Infinity;
  for (let on = bend; on < bend + 14; on += 2) {
    const [x, z, c, s] = poseAt(ahead(on * metre), 0);
    if (near.some((o) => isCyclist(o) && c * o.cos + s * o.sin < -.7
      && boxOverlap(x, z, c, s, car.long, car.wide, o.x, o.z, o.cos, o.sin, o.long, o.wide, -closer) > 0)) return Math.max(0, bend - 4) * metre;
  }
  return Infinity;
};
