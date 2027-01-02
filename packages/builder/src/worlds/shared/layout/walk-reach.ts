// The walk nodes a place or a resident may stand on: the largest connected walk network, joined by each ferry line
// to the network on every shore it serves. Water parts walk networks and a ferry is the way across, so a place on
// the far shore binds to its own shore instead of to the nearest node of the biggest one.
type Xz = readonly [x: number, z: number];

// How far from a pier its shore's walk network may begin (scene units).
const PIER_REACH = 60;

interface FerryService { mode?: unknown; stops?: readonly { path?: readonly (readonly number[])[] }[] }

/** Each ferry service's piers (where each leg's course starts), from a compiled world's services. */
export function ferryPiers(services: Readonly<Record<string, unknown>> | undefined): Xz[][] {
  return Object.values(services ?? {}).flatMap((service) => {
    const { mode, stops } = service as FerryService;
    if (mode !== "ferry" || !Array.isArray(stops)) return [];
    return [stops.flatMap((stop): Xz[] => {
      const pose = stop.path?.[0];
      return pose && pose.length >= 4 ? [[pose[1]!, pose[3]!]] : [];
    })];
  });
}

/** The nodes of the largest walk network and of every network a ferry line joins to it, each network in
 *  breadth-first order from its first linked node. `entries: false` leaves out the links from a place into its
 *  building (`walk/entry/`). For transit stops, `streetsOnly` also excludes the paths from
 *  the curb to a particular entrance or a visitor's standing spot. `indoors: false` leaves out the stairs and doors inside. */
export function walkReach(
  nodes: readonly (readonly number[])[], links: readonly (readonly unknown[])[],
  ferries: readonly (readonly Xz[])[] = [],
  { entries = true, streetsOnly = false, indoors = true }: { entries?: boolean; streetsOnly?: boolean; indoors?: boolean } = {},
): number[] {
  const adjacency: number[][] = Array.from({ length: nodes.length }, () => []), touched: number[] = [];
  for (const [from, to, section] of links) {
    if (typeof from !== "number" || typeof to !== "number" || from < 0 || to < 0 || from >= nodes.length || to >= nodes.length) continue;
    if (typeof section !== "string" || !section.startsWith("walk/")) continue;
    if ((!entries || streetsOnly) && section.startsWith("walk/entry/")) continue;
    if (streetsOnly && /^walk\/(entrance|doorway|park-path)\//.test(section)) continue;
    if ((streetsOnly || !indoors) && /^walk\/(stairs|door|threshold)\//.test(section)) continue;
    for (const [a, b] of [[from, to], [to, from]] as const) {
      if (!adjacency[a]!.length) touched.push(a);
      adjacency[a]!.push(b);
    }
  }
  const networkOf = new Int32Array(nodes.length).fill(-1), networks: number[][] = [];
  for (const start of touched) {
    if (networkOf[start]! >= 0) continue;
    const id = networks.length, queue = [start];
    networkOf[start] = id;
    for (let i = 0; i < queue.length; i++) {
      for (const next of adjacency[queue[i]!]!) if (networkOf[next]! < 0) { networkOf[next] = id; queue.push(next); }
    }
    networks.push(queue);
  }
  if (!networks.length) return [];
  const main = networks.reduce((best, network, i) => (network.length > networks[best]!.length ? i : best), 0);
  // Ferry lines join the networks at their piers; keep every network joined to the main one.
  const joined = new Set([main]);
  const lines = ferries.map((piers) => new Set(piers.flatMap((pier) => {
    let best = -1, bestD2 = PIER_REACH * PIER_REACH;
    for (const i of touched) {
      const d2 = (nodes[i]![0]! - pier[0]) ** 2 + (nodes[i]![2]! - pier[1]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
    return best < 0 ? [] : [networkOf[best]!];
  })));
  for (let grew = true; grew;) {
    grew = false;
    for (const line of lines) {
      if (![...line].some((n) => joined.has(n))) continue;
      for (const n of line) if (!joined.has(n)) { joined.add(n); grew = true; }
    }
  }
  return [...joined].flatMap((n) => networks[n]!);
}
