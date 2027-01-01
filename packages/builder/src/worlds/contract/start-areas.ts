import { cityOfLayout } from "../engines/street/layout/index.ts";

/** The districts a new simulation on a paged city may start in. */
export function startAreas(layout: string | undefined): { id: string; name: string }[] {
  const city = cityOfLayout(layout);
  if (!city?.definition.map.pages) return [];
  return city.areas.filter((area) => area.role === "district")
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}
