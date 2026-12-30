import { onLookChange } from "../../../core/index.ts";
import { detailedCityData } from "../layout/city-data-choice.ts";

/** The real Doral resort (measured ground, modelled venues, palms and cars) shows only in the detailed look; the other
 * looks draw the plain map city. */
export const realDoral = (city: string | undefined): boolean => city === "doral" && detailedCityData();

/** The two versions of Doral share no tiles, so the page opens again when the chosen look needs the other one. */
export function reopenOnDoralLook(city: string | undefined, signal: AbortSignal): void {
  const shown = realDoral(city);
  if (city === "doral") onLookChange(() => { if (realDoral(city) !== shown) globalThis.location.reload(); }, signal);
}
