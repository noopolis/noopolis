/** Used plates and cups as the page shows them: left where somebody finished with them, taken to the kitchen, or washed up. */
export interface DishSignal {
  kind: "dish"; did: "left" | "moved" | "clean"; place: string; room: string;
  /** Whose each one is, and for one just left what it is. */
  of: string[]; item?: "plate" | "cup";
}

const DID = { "dish-left": "left", "dish-moved": "moved", "dish-clean": "clean" } as const;

export function dishSignal(kind: string, { agent, place, room, item, of }: Record<string, unknown>): DishSignal | undefined {
  if (!Object.hasOwn(DID, kind) || typeof place !== "string" || typeof room !== "string") return undefined;
  const did = DID[kind as keyof typeof DID];
  if (did === "left") return typeof agent === "string" ? { kind: "dish", did, place, room, of: [agent], item: item === "cup" ? "cup" : "plate" } : undefined;
  return Array.isArray(of) ? { kind: "dish", did, place, room, of: of.filter((who): who is string => typeof who === "string") } : undefined;
}
