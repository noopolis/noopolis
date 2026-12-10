// What each named agent wears while the Clothing package is installed (docs/clothing.md), as the world draws it: the
// outfit the design starts it in, or the one a frame says it wears at that frame's tick (a change of clothes in the
// run's record). Looks only: the session never reads it. Without Clothing no one wears anything here.
import { checkedClothes, clothesOf, clothesSchema, readClothing, type Clothes, type Society } from "@noopolis/model";

/** What the world draws an agent wearing at the frame it shows, and how hard it rains there (0 to 1). */
export interface WornNow {
  of(id: string): Clothes | undefined;
  rain: number;
}

/** A frame's outfits by agent id, each checked; undefined when it carries none. */
export function normalizeWorn(input: unknown): Readonly<Record<string, Clothes>> | undefined {
  if (!input || typeof input !== "object") return undefined;
  let worn: Record<string, Clothes> | undefined;
  for (const [id, value] of Object.entries(input)) {
    const parsed = clothesSchema.safeParse(value);
    if (parsed.success) (worn ??= {})[id] = checkedClothes(parsed.data);
  }
  return worn;
}

type DressedSociety = Pick<Society, "id" | "people" | "liveSession">;

/** The outfits a frame shows, following edits to the design (checked a few times a second): a frame's own outfit
 * first, else the agent's starting one. Undefined while Clothing is not installed. */
export function liveWorn(project: DressedSociety, now: () => number = () => performance.now()):
  (frame: { worn?: Readonly<Record<string, Clothes>> | undefined; weather?: { rain: number } | null | undefined } | null) => WornNow | undefined {
  let key: string | undefined, starting: ReadonlyMap<string, Clothes> | undefined, checked = -Infinity;
  const stamp = (): string => JSON.stringify(project.liveSession?.clothing ?? null) + "|" + project.people.map((p) => p.id + ":" + JSON.stringify(p.clothes ?? "")).join(",");
  const startingOutfits = (): ReadonlyMap<string, Clothes> | undefined => {
    const at = now();
    if (at - checked > 200) {
      checked = at;
      const next = stamp();
      if (next !== key) {
        key = next;
        let installed = false;
        try { installed = readClothing(project) !== undefined; } catch { installed = false; }
        starting = installed ? new Map(project.people.map((person) => [person.id, clothesOf(project, person)])) : undefined;
      }
    }
    return starting;
  };
  return (frame) => {
    const outfits = startingOutfits();
    if (!outfits) return undefined;
    const worn = frame?.worn;
    return { of: (id) => worn?.[id] ?? outfits.get(id), rain: frame?.weather?.rain ?? 0 };
  };
}
