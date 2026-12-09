// The Library's voice and memory presets: the built-in ones and the user's own.
import { isProfileAsset, type LibraryAsset } from "@noopolis/model";
import { startingMemories, voices } from "./library-profiles.ts";

// An asset listed in the Library, always with an id.
export interface CatalogItem extends LibraryAsset { id: string }

// The workspace fields the asset catalog reads.
export interface AssetSource {
  catalog?: CatalogItem[] | undefined;
}

const stock: CatalogItem[] = [...voices, ...startingMemories];

// Built-in presets and the user's own; items an older version saved as tools are no longer listed.
export function catalog(data: AssetSource): CatalogItem[] {
  const entries = new Map(stock.map((a) => [a.id, a]));
  for (const a of data.catalog || []) if (isProfileAsset(a)) entries.set(a.id, a);
  return [...entries.values()];
}

// Saves a preset to the user's catalog.
export function saveAsset(data: AssetSource, asset: CatalogItem): void {
  if (!isProfileAsset(asset)) throw Error("Only voice and memory presets are saved here.");
  data.catalog = [...(data.catalog || []).filter((a) => a.id !== asset.id), asset];
}
