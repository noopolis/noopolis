// Marks the narrow passages of the pedestrian graph for Simfile's alternating conflict discs.
// A crossing shorter than a stride or two is a jog between two walkways side by side: two
// streams meeting head on there cannot pass, so one way waits while the other goes, in turns.

/** A Simfile 0.2 `navigation.conflicts` disc that alternates between the two ways through it. */
export interface PassageDisc { node: number; radius: number; approach: number; alternate: number }

const JOG = 1.5, RADIUS = 6, APPROACH = 16, ALTERNATE = 6;

/**
 * Adds the narrow passages' discs to a navigation whose crowd streams flow in groups. It runs once the walk links are
 * final: road traffic cuts the walk links short of its own discs, and these must not be cut after routes use them.
 */
export function addNarrowPassages(navigation: { nodes?: unknown; links?: unknown; conflicts?: unknown; flow_groups?: unknown }): void {
  const passages = navigation.flow_groups ? narrowPassages(navigation) : [];
  if (passages.length) navigation.conflicts = [...(Array.isArray(navigation.conflicts) ? navigation.conflicts : []), ...passages];
}

/** One alternating disc at each short crossing of `navigation`, centred on its lower node, unless that node has a disc already. */
export function narrowPassages(navigation: { nodes?: unknown; links?: unknown; conflicts?: unknown }): PassageDisc[] {
  const nodes = Array.isArray(navigation.nodes) ? navigation.nodes as unknown[] : [];
  const links = Array.isArray(navigation.links) ? navigation.links as unknown[] : [];
  const at = (id: unknown): number[] | undefined => {
    const node = typeof id === "number" ? nodes[id] : undefined;
    return Array.isArray(node) && typeof node[0] === "number" && typeof node[2] === "number" ? node as number[] : undefined;
  };
  const taken = new Set(Array.isArray(navigation.conflicts) ? navigation.conflicts.map((disc: { node?: unknown }) => disc.node) : []);
  const centres = new Set<number>();
  for (const link of links) {
    if (!Array.isArray(link) || typeof link[2] !== "string" || !link[2].startsWith("walk/crossing/")) continue;
    const a = at(link[0]), b = at(link[1]);
    if (a && b && Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) < JOG) centres.add(Math.min(link[0] as number, link[1] as number));
  }
  return [...centres].filter((node) => !taken.has(node)).sort((x, y) => x - y).map((node) => ({ node, radius: RADIUS, approach: APPROACH, alternate: ALTERNATE }));
}
