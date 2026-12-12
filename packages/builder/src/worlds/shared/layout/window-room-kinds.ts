// The room behind each backdrop window, picked by the facade shader from the wall's seed, the window's column and its
// storey (three/facade-interior-chunks.ts draws it by interior mapping). This file holds the same pick in TypeScript,
// with the numbers the shader is generated from, so tests can check the mix: living rooms, kitchens and bedrooms up the
// storeys, a stairwell up one column of about half the houses, and shops or offices on the ground floor of shops and
// blocks.

export const WindowRoomKind = { living: 0, kitchen: 1, bedroom: 2, stair: 3, office: 4, shop: 5 } as const;
export type WindowRoomKindId = (typeof WindowRoomKind)[keyof typeof WindowRoomKind];

// Up to LIVING a living room, up to KITCHEN a kitchen, else a bedroom.
// A ground floor under shops or blocks is a shop up to SHOP, else an office.
export const ROOM_SHARE = { living: 0.42, kitchen: 0.64, shop: 0.6 } as const;
// The share of houses with a stairwell window, and the columns it may stand in (counted from the wall's start).
export const STAIR = { share: 0.5, columns: 2 } as const;
// The salts the shader's rand takes for each pick.
export const ROOM_SALT = { stairPick: [6, 77], stairColumn: [5, 77], room: 101, shop: 131 } as const;

/** The facade shader's rand(a, b, c), bit for bit: a PCG-style hash of three non-negative integers, 0 to 1. */
export function facadeRand(a: number, b: number, c: number): number {
  const x = Math.max(0, a) >>> 0, y = Math.max(0, b + 64) >>> 0, z = Math.max(0, c + 16) >>> 0;
  let h = (Math.imul(x, 747796405) + Math.imul(y, 2891336453 | 0) + Math.imul(z, 277803737)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 2246822519 | 0) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 3266489917 | 0) >>> 0;
  h ^= h >>> 16;
  return (h & 65535) / 65535;
}

/** The room behind window `col` on storey `k` (0 the ground floor) of a wall with this seed and facade style. */
export function windowRoomKind(seed: number, col: number, k: number, style: number): WindowRoomKindId {
  if (k < 0.5 && style > 1.5)
    return facadeRand(seed, col, ROOM_SALT.shop) < ROOM_SHARE.shop ? WindowRoomKind.shop : WindowRoomKind.office;
  if (style > 0.5 && style < 3.5 && k > 0.5 && facadeRand(seed, ...ROOM_SALT.stairPick) < STAIR.share
    && col === Math.floor(facadeRand(seed, ...ROOM_SALT.stairColumn) * STAIR.columns)) return WindowRoomKind.stair;
  const r = facadeRand(seed, col, k + ROOM_SALT.room);
  return r < ROOM_SHARE.living ? WindowRoomKind.living : r < ROOM_SHARE.kitchen ? WindowRoomKind.kitchen : WindowRoomKind.bedroom;
}
