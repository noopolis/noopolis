// Canonical playback order for the landing slideshow reel.
// Edit this list to steer the film order for both headless capture and the static website build.
import type { LandingShot } from "./landing-shot-types.ts";

export const LANDING_REEL_ORDER: readonly string[] = [
  "amsterdam-canals",                // 1. Dusk canals opener
  "paris-eiffel",                    // 2. Golden-hour Eiffel orbit
  "berlin-friedrichstrasse-platform", // 3. Early S-Bahn train arrival and departure
  "tokyo-marunouchi",                // 4. Morning rail-to-rail match cut over Tokyo Station
  "new-york-midtown",                // 5. Late-afternoon Midtown skyline
  "berlin-alexanderplatz",           // 6. Low multi-modal intersection pass
  "berlin-reichstag",                // 7. Sunlit Reichstag arc
  "berlin-tv-tower",                 // 8. Warm afternoon Fernsehturm orbit
  "berlin-alexanderplatz-crossing",  // 9. Street-level Spandauer Strasse traffic
  "athens-acropolis",                // 10. Dawn ascent to the Parthenon
  "rome-forum",                      // 11. Golden-hour Forum and Colosseum
  "florence-ponte-vecchio",          // 12. Dusk Arno to Duomo wrapping back into Amsterdam canals
];

export function orderLandingShots(
  shots: readonly LandingShot[],
  order: readonly string[] = LANDING_REEL_ORDER,
): readonly LandingShot[] {
  const byId = new Map<string, LandingShot>();
  for (const shot of shots) {
    if (byId.has(shot.id)) throw Error(`Duplicate landing shot definition: ${shot.id}`);
    byId.set(shot.id, shot);
  }
  const seen = new Set<string>();
  const ordered: LandingShot[] = [];
  for (const id of order) {
    if (seen.has(id)) throw Error(`Duplicate shot id in LANDING_REEL_ORDER: ${id}`);
    const shot = byId.get(id);
    if (!shot) throw Error(`Unknown shot id in LANDING_REEL_ORDER: ${id}`);
    seen.add(id);
    ordered.push(shot);
  }
  const omitted = shots.filter((s) => !seen.has(s.id)).map((s) => s.id);
  if (omitted.length) throw Error(`Omitted shot(s) from LANDING_REEL_ORDER: ${omitted.join(", ")}`);
  return ordered;
}
