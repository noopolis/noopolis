// One page of an open tree register read as register trees, for city-trees-fetch.ts. A DSO API (Amsterdam's Bomen)
// gives a height class ("d. 12 tot 15 m."); a WFS (Berlin's Baumbestand) gives the botanical name, else the genus, and
// the height in metres. Pure, so tests read sample pages without the network.
import type { RegisterTree } from "./city-map-bake-trees-core.ts";

export type RegisterFormat = "dso" | "wfs";
interface Feature { id?: unknown; geometry?: { coordinates?: unknown[] }; properties?: Record<string, unknown> }
interface Link { rel?: string; href?: string }
interface Page { features?: Feature[]; _links?: Link[]; links?: Link[] }

const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const count = (value: unknown): number => typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) || 0 : 0;

/** The trees of a page and the next page's address, if any. */
export function registerPage(format: RegisterFormat, json: unknown): { trees: RegisterTree[]; next?: string } {
  const page = json as Page, trees: RegisterTree[] = [];
  for (const f of page.features ?? []) {
    const [lon, lat] = f.geometry?.coordinates ?? [], p = f.properties ?? {};
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    if (format === "wfs") {
      const id = text(p["gisid"]) || text(f.id);
      const heightM = count(p["baumhoehe"]);
      if (id) trees.push({ id, lon, lat, species: text(p["art_bot"]) || text(p["gattung"]), height: "", year: count(p["pflanzjahr"]),
        ...heightM > 0 && heightM < 60 && { heightM } });
    } else if (typeof p["id"] === "number") {
      trees.push({ id: p["id"], lon, lat, species: text(p["soortnaam"]), height: text(p["boomhoogteklasseActueel"]), year: count(p["jaarVanAanleg"]) });
    }
  }
  const next = (page._links ?? page.links ?? []).find((link) => link.rel === "next")?.href;
  return { trees, ...next && { next } };
}
