export interface PickerCard {
  id: string;
  choiceId: string;
  section: "ready" | "cities" | "more";
  kind: "team" | "organization" | "society";
  badge: string;
  name: string;
  shortName: string;
  description: string;
  placeLabel: string;
  countLabel: string;
  question: string;
  inspectChange: string;
  who: string;
  cover: string;
  openingMap?: string | undefined;
  layout?: string | undefined;
  skin?: string | undefined;
  launch?: { name: string; template: string } | undefined;
}

export const pickerGroups = [
  ["ready", "Ready to run", "Ready-made societies and scenes"],
  ["cities", "Real cities", "With residents or empty map"],
  ["more", "More starts", "Teams, organizations, and blank worlds"],
] as const;

export interface SavedPickerCard {
  id: string;
  name: string;
  cover: string;
  active: boolean;
}

function object(value: unknown): Partial<Record<string, unknown>> | undefined {
  return typeof value === "object" && value !== null ? value as Partial<Record<string, unknown>> : undefined;
}

export function savedProjectCover(cards: readonly PickerCard[], layout: unknown, skin: unknown): string {
  return cards.find((card) => card.layout && card.layout === layout)?.cover
    ?? cards.find((card) => card.skin && card.skin === skin)?.cover
    ?? "covers/skin-city.avif";
}

/** Reads the index fields this screen needs from the same storage record the app opens. */
export function savedPickerCards(raw: string | null, cards: readonly PickerCard[]): SavedPickerCard[] {
  try {
    const data = object(JSON.parse(raw ?? "null"));
    if (!data || data["version"] !== 1 || !Array.isArray(data["societies"])) return [];
    const result: SavedPickerCard[] = [];
    for (const entry of data["societies"]) {
      const project = object(entry);
      const id = project?.["id"], name = project?.["name"];
      if (!project || typeof id !== "string" || typeof name !== "string") continue;
      const root = Array.isArray(project["teams"])
        ? project["teams"].map(object).find((team) => team?.["id"] === project["rootGroupId"])
        : undefined;
      const layout = project["worldLayout"] ?? root?.["worldLayout"];
      const skin = project["sceneRenderer"] ?? root?.["sceneRenderer"];
      const cover = savedProjectCover(cards, layout, skin);
      result.push({ id, name, cover, active: id === data["active"] });
    }
    return result.reverse().sort((a, b) => Number(b.active) - Number(a.active));
  } catch {
    return [];
  }
}
