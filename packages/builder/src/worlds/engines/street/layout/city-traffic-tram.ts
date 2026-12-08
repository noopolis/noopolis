// Tags tram service bodies with the `tram` movement profile and binds shared tram-road crossing
// nodes onto `stop.via` so Simfile's `applySharedNodeYielding` makes road vehicles yield to trams.

interface TramStop {
  id: string;
  path?: number[][] | undefined;
  via?: [number, number][] | undefined;
  [key: string]: unknown;
}

interface TramService {
  mode?: string | undefined;
  stops?: TramStop[] | undefined;
  [key: string]: unknown;
}

export interface TramBindingWorld {
  services?: Record<string, TramService>;
  bodies?: Record<string, Record<string, unknown>>;
  navigation?: {
    nodes?: number[][];
    links?: unknown[][];
    conflicts?: { node: number; radius: number; approach: number }[];
  };
}

const MAX_TRAM_ROAD_CROSSINGS = 16;

function linkClasses(link: unknown[]): string[] | undefined {
  const opt = typeof link[2] === "string" ? link[3] : link[2];
  if (!opt || typeof opt !== "object") return undefined;
  const classes = (opt as { classes?: unknown }).classes;
  return Array.isArray(classes) ? (classes as string[]) : undefined;
}

function linkSection(link: unknown[]): string | undefined {
  return typeof link[2] === "string" ? link[2] : undefined;
}

function linkLanes(link: unknown[]): number | undefined {
  const opt = typeof link[2] === "string" ? link[3] : link[2];
  if (!opt || typeof opt !== "object") return undefined;
  const lanes = (opt as { lanes?: unknown }).lanes;
  return typeof lanes === "number" ? lanes : undefined;
}

function pointSegDist2(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { d2: number; t: number } {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-6) return { d2: (px - ax) ** 2 + (pz - az) ** 2, t: 0 };
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  const cx = ax + dx * t, cz = az + dz * t;
  return { d2: (px - cx) ** 2 + (pz - cz) ** 2, t };
}

/**
 * Assigns `profile: "tram"` to every tram service body and connects tram legs that cross car roads
 * through shared navigation nodes (`stop.via` + split road link) for cross-profile yielding.
 */
export function bindTramRoadCrossings(
  world: TramBindingWorld,
  linked: Set<string>,
  roadOffset: number,
  roadEnd: number,
  canSplit?: (ax: number, az: number, bx: number, bz: number) => boolean,
): number {
  for (const body of Object.values(world.bodies ?? {})) {
    const svc = body.service as { line?: string } | undefined;
    if (svc?.line && world.services?.[svc.line]?.mode === "tram") body.profile = "tram";
  }

  const nav = world.navigation;
  const nodes = nav?.nodes;
  const links = nav?.links;
  if (!nodes || !links) return 0;

  // Snapshot indices of road links that can be split at tram crossings.
  const roadLinks: { index: number; from: number; to: number }[] = [];
  for (let i = 0; i < links.length; i++) {
    const link = links[i]!;
    const from = link[0], to = link[1];
    if (typeof from !== "number" || typeof to !== "number") continue;
    if (from < roadOffset || from >= roadEnd || to < roadOffset || to >= roadEnd) continue;
    const classes = linkClasses(link);
    if (!classes?.includes("r")) continue;
    roadLinks.push({ index: i, from, to });
  }
  if (!roadLinks.length) return 0;

  const splitRoadLink = (from: number, to: number, crossNode: number): boolean => {
    const idx = links.findIndex((l) => l[0] === from && l[1] === to);
    if (idx < 0) return false;
    const orig = links[idx]!;
    const classes = linkClasses(orig) ?? ["r"];
    const sec = linkSection(orig);
    const lanes = linkLanes(orig);
    const nextClasses = classes.includes("s") ? classes : [...classes, "s"];
    const opts = { classes: nextClasses, ...(lanes && lanes > 1 ? { lanes } : {}) };
    if (linked.has(`${from}>${crossNode}`) || linked.has(`${crossNode}>${to}`)) return false;
    links.splice(idx, 1);
    linked.delete(`${from}>${to}`);
    if (sec) links.push([from, crossNode, sec, opts], [crossNode, to, sec, opts]);
    else links.push([from, crossNode, opts], [crossNode, to, opts]);
    linked.add(`${from}>${crossNode}`);
    linked.add(`${crossNode}>${to}`);
    return true;
  };

  let boundCount = 0;
  const usedRoadLink = new Set<string>();

  for (const service of Object.values(world.services ?? {})) {
    if (service.mode !== "tram" || !service.stops?.length) continue;
    for (const stop of service.stops) {
      if (boundCount >= MAX_TRAM_ROAD_CROSSINGS) return boundCount;
      if (stop.via?.length || !stop.path || stop.path.length < 3) continue;

      const crossings: { p: number; node: number }[] = [];
      for (let k = 1; k < stop.path.length - 1; k++) {
        if (boundCount >= MAX_TRAM_ROAD_CROSSINGS) break;
        const kp = stop.path[k]!;
        const [p = 0, x = 0, y = 0, z = 0, h = 0] = kp;
        if (kp.length < 5 || p <= 0.02 || p >= 0.98) continue;
        if (crossings.length && p - crossings.at(-1)!.p < 0.08) continue;

        let bestEdge: { from: number; to: number; t: number } | undefined;
        let bestD2 = 2.2 * 2.2;
        for (const edge of roadLinks) {
          const ek = edge.from < edge.to ? `${edge.from}|${edge.to}` : `${edge.to}|${edge.from}`;
          if (usedRoadLink.has(ek)) continue;
          const a = nodes[edge.from]!, b = nodes[edge.to]!;
          const { d2, t } = pointSegDist2(x, z, a[0]!, a[2]!, b[0]!, b[2]!);
          if (t < 0.12 || t > 0.88) continue;
          if (d2 < bestD2) { bestD2 = d2; bestEdge = { from: edge.from, to: edge.to, t }; }
        }
        if (!bestEdge) continue;
        const aNode = nodes[bestEdge.from]!, bNode = nodes[bestEdge.to]!;
        const hasRev = linked.has(`${bestEdge.to}>${bestEdge.from}`);
        const splitClears = (px: number, pz: number): boolean => !canSplit || (
          canSplit(aNode[0]!, aNode[2]!, px, pz) && canSplit(px, pz, bNode[0]!, bNode[2]!)
          && (!hasRev || (canSplit(bNode[0]!, bNode[2]!, px, pz) && canSplit(px, pz, aNode[0]!, aNode[2]!)))
        );
        let cx = x, cz = z;
        if (!splitClears(cx, cz)) {
          cx = aNode[0]! + (bNode[0]! - aNode[0]!) * bestEdge.t;
          cz = aNode[2]! + (bNode[2]! - aNode[2]!) * bestEdge.t;
          if (Math.hypot(cx - x, cz - z) > 0.45 || !splitClears(cx, cz)) continue;
        }

        const crossNode = nodes.length;
        nodes.push([cx, y, cz, h]);
        if (!splitRoadLink(bestEdge.from, bestEdge.to, crossNode)) {
          nodes.pop();
          continue;
        }
        // Split reverse direction too if two-way.
        if (hasRev) {
          splitRoadLink(bestEdge.to, bestEdge.from, crossNode);
        }
        const ek = bestEdge.from < bestEdge.to ? `${bestEdge.from}|${bestEdge.to}` : `${bestEdge.to}|${bestEdge.from}`;
        usedRoadLink.add(ek);
        crossings.push({ p, node: crossNode });
        nav.conflicts ??= [];
        nav.conflicts.push({ node: crossNode, radius: 1.6, approach: 16 });
        boundCount++;
      }

      if (!crossings.length) continue;
      const first = stop.path[0]!, last = stop.path.at(-1)!;
      if (first.length < 5 || last.length < 5) continue;
      const startNode = nodes.length;
      nodes.push([first[1]!, first[2]!, first[3]!, first[4]!]);
      const endNode = nodes.length;
      nodes.push([last[1]!, last[2]!, last[3]!, last[4]!]);

      const chain: [number, number][] = [
        [first[0]!, startNode],
        ...crossings.map((c): [number, number] => [c.p, c.node]),
        [last[0]!, endNode],
      ];
      for (let i = 1; i < chain.length; i++) {
        const a = chain[i - 1]![1], b = chain[i]![1];
        if (!linked.has(`${a}>${b}`)) {
          linked.add(`${a}>${b}`);
          links.push([a, b, { classes: ["t"] }]);
        }
      }
      stop.via = chain;
    }
  }
  return boundCount;
}
