// Where the spectators of the Amphitheatre come from and go home to: the street doors of the houses round it. Each way
// to an opening goes on along the real streets, a lane for each file, and turns off into a doorway; nobody steps into
// view or out of it in the open. The lanes lie side by side in one order, so no file crosses another.
// Inferred: that they lived in these houses, and who in which. Metres in the building's own frame.
export type UV = readonly [number, number];
/** A door in a house front, then the points between it and the lane, if it stands on a side street. */
type Home = readonly [door: UV, ...by: UV[]];
interface Lane { readonly street: readonly UV[]; readonly homes: readonly Home[] }

/** The street lanes from near the Amphitheatre outward, by entrance and side or by outside stair. */
export const HOME_LANES: Readonly<Record<string, Lane>> = {
  "north.west": {
    street: [[-178.4, 44.8], [-178.5, 52], [-177.6, 90], [-177.2, 150], [-175.8, 190], [-175.9, 220], [-175.6, 231.8], [-176, 275.8]],
    homes: [[[-175.2, 95.3]], [[-175.6, 114]], [[-175.6, 131]], [[-175.5, 138.5]], [[-174.8, 168.5]], [[-174.5, 179.2]], [[-174.3, 183.7]], [[-174, 213.2]], [[-173.9, 223.1]], [[-173.3, 254.2]], [[-173.2, 262.8]], [[-173, 273.6]]],
  },
  "north.east": {
    street: [[-180, 42.9], [-182.4, 47], [-182.2, 90], [-181.8, 130], [-181.2, 190], [-180.1, 215.8], [-179.4, 232.6], [-178.2, 265.8]],
    homes: [[[-184.2, 83.1]], [[-184, 85.9]], [[-183.8, 89.9]], [[-183.4, 107.8]], [[-183.3, 122.7]], [[-183.3, 127.1]], [[-183.3, 133.7]], [[-184.9, 139.9]], [[-184.7, 150.6]], [[-184.3, 161.5]], [[-184.2, 165.3]],
      [[-183.9, 168.5]], [[-183.9, 173.8]], [[-183.3, 190]], [[-181.2, 216.5]], [[-180.8, 227.2]], [[-179.7, 244.8]], [[-179.6, 250.4]], [[-179.9, 259.5]], [[-179.9, 264.7]]],
  },
  "stair-wnw-north": {
    street: [[-83.85, 150], [-83.35, 170], [-84.6, 184], [-85.2, 195], [-84.6, 218], [-83.5, 224], [-83.1, 228.4], [-85.3, 229.6], [-100, 229.8], [-125, 230.4], [-150, 231.1], [-166, 231.8]],
    homes: [[[-87, 232]], [[-115.1, 228.2]], [[-123.1, 232.2]], [[-126.8, 228.4]], [[-129.5, 232.4]], [[-140.6, 232.6]], [[-155.7, 229.7]], [[-165.6, 233.3]]],
  },
  "stair-wnw-south": {
    street: [[-82.2, 150], [-81.6, 170], [-83, 184], [-83.55, 195], [-82.75, 224], [-82.2, 240], [-82.2, 254], [-82.55, 270], [-82.5, 301]],
    homes: [[[-83.9, 241.2]], [[-84.1, 277.4]], [[-84, 286.8]], [[-83.9, 289.8]], [[-83.9, 299.9]]],
  },
  "stair-wsw-north": {
    street: [[-80.55, 150], [-80, 170], [-81.35, 184], [-81.95, 195], [-81.25, 224], [-81.4, 240], [-81.35, 254], [-81.65, 270], [-81.6, 300], [-81.2, 329]],
    homes: [[[-79.7, 248.6]], [[-79.3, 255.2]], [[-79, 290.3]], [[-78.2, 315.6]], [[-78.2, 321.7]], [[-78.2, 327.4]]],
  },
  "stair-wsw-south": {
    street: [[81.4, 130], [82, 140], [87.5, 186], [87, 200], [86, 218], [85.9, 222.5], [84.9, 224], [60, 224.1], [19.8, 226], [-10.4, 226], [-38, 226.6]],
    homes: [[[71.9, 222.4]], [[62.7, 222.7]], [[56.5, 222.8]], [[-3.5, 224.4]], [[-9.8, 224.4]], [[-36.8, 224.4]]],
  },
  "south.west": {
    street: [[83.25, 130], [83.5, 140], [89.15, 186], [88.55, 200], [87.4, 218], [86.9, 223.9], [85.8, 225.2], [60, 226], [20, 227.4], [8, 227.8], [-10, 228.4], [-66, 229.2]],
    homes: [[[-12.9, 230.6]], [[-27.8, 230.9]], [[-43, 231.1]], [[-49.8, 231.5]], [[-53.2, 231.3]], [[-58, 231.6]], [[-65.3, 231.7]]],
  },
  "south.east": {
    street: [[85.35, 130], [85.6, 140], [91.25, 186], [90.65, 200], [89.5, 218], [88.8, 225.4], [87.7, 227.6], [60, 227.9], [20, 228.5], [10, 228.7]],
    homes: [[[66.8, 229.1]], [[49, 229.3]], [[37.4, 229.5]], [[25.1, 229.9]], [[18.5, 230]], [[10.3, 230.2]]],
  },
  "stair-sse-single": {
    street: [[87.5, 127], [88, 140], [93.2, 186], [92.4, 200], [90.8, 218.2], [89.8, 232], [88.6, 255], [86.8, 263.2], [60, 264.7], [20, 265.5], [7.6, 265.7], [5.6, 268.4], [5.5, 300.2], [4, 303.5], [-20, 304.1], [-75, 304.7]],
    homes: [[[8.7, 273.8]], [[7.5, 292.9]], [[-2.3, 267.8], [-2.3, 266], [4.5, 265.6]], [[2.8, 321.9], [5.5, 321.9]], [[-70.8, 302.7]], [[-74.5, 302.7]]],
  },
  "stair-nne-single": {
    street: [[-174, -2.4], [-183.2, 19.3], [-190, 21.1], [-255, 12.6], [-261.4, 60.1], [-267.6, 107.8], [-273.7, 155.5]],
    homes: [[[-221.1, 13.3]], [[-253.2, 26.6]], [[-247.6, 58.2], [-247.8, 61.9]], [[-228.4, 68.3], [-227.9, 64.5]], [[-259.4, 74.2]], [[-266.8, 73.2]], [[-262.2, 94.8]], [[-280.3, 102.5], [-280.8, 106.1]],
      [[-233.8, 108.5], [-234.2, 112.2]], [[-234.7, 115.8], [-234.2, 112.2]], [[-268.3, 142.4]], [[-275.7, 141.5]], [[-261, 160.9], [-260.5, 157.2]], [[-219.8, 158.7], [-220.3, 162.5]], [[-220.8, 166.1], [-220.3, 162.5]]],
  },
};
/** How far behind the house front a way ends: a whole body is through the doorway by then. */
export const INSIDE_M = 1;

/** The way from inside a house to the arena's end of its lane. */
export function homePath(lane: string, home: number): UV[] {
  const { street, homes } = HOME_LANES[lane]!, [door, ...by] = homes[home]!, turn = by.at(-1) ?? door;
  let off = Infinity, last = 0, leaves: UV = street[0]!;
  for (let i = 1; i < street.length; i++) {
    const a = street[i - 1]!, b = street[i]!, du = b[0] - a[0], dv = b[1] - a[1], t = Math.max(0, Math.min(1, ((turn[0] - a[0]) * du + (turn[1] - a[1]) * dv) / (du * du + dv * dv)));
    const at: UV = [a[0] + du * t, a[1] + dv * t], d = Math.hypot(at[0] - turn[0], at[1] - turn[1]);
    if (d < off - 1e-6) { off = d; last = i; leaves = at; }
  }
  const path = [door, ...by, leaves].filter((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1]![0], p[1] - all[i - 1]![1]) > 0.05);
  const [next] = path.slice(1), out = Math.hypot(door[0] - next![0], door[1] - next![1]);
  const inside: UV = [door[0] + ((door[0] - next![0]) / out) * INSIDE_M, door[1] + ((door[1] - next![1]) / out) * INSIDE_M];
  return [inside, ...path, ...street.slice(0, last).reverse().filter((p) => Math.hypot(p[0] - leaves[0], p[1] - leaves[1]) > 0.05)];
}
