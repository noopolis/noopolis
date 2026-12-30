// All-day rack-to-rack bicycle waves for cities whose pedestrian walkingDay (`flow_demand`) shrank shared
// outings and caps walk-leg departures. Keeps riders strictly on bike_parking nodes (zero walk legs, zero
// impact on pedestrian counters) and follows the empirical urban hourly bicycle curve:
//   - CBS StatLine 84708NED (ODiN 2023/2024, Vervoerwijzen=A018984 Fiets, RegioS=1018850 Zeer sterk stedelijk):
//     cycling min/person/hour: 00-07=0.059, 07-09=1.205, 09-12=1.210, 12-16=1.337, 16-18=1.400, 18-24=0.483.
//   - Urban permanent bicycle counter 24h profile (opendata.paris.fr comptage-velo-donnees-compteurs):
//     midday plateau 10:00-15:00 near 50% of the 08:30 peak, evening peak 17:00-18:00, evening taper 19:00-23:00.
import type { SimCohort } from "@noopolis/model";

interface RackInfo {
  readonly at: readonly [number, number, number];
  readonly osm: boolean;
}

interface WaveTemplate {
  readonly weight: number;
  readonly outFrom: string;
  readonly outTo: string;
  readonly stay: readonly [string, string];
  readonly backFrom: string;
  readonly backTo: string;
}

// Every wave is a round-trip (`origin -> dest -> origin`) so riders finish back at `origin` well before the next
// morning's opening (02:29). Times are relative to DAY_START (04:00): "09:00" = 13:00 local, "13:30" = 17:30,
// "18:10" = 22:10. Morning 08:00-09:00 ("04:00"-"05:00") stays with resident commute cohorts so morning
// bikeShare stays faithful to the city survey.
const ALL_DAY_WAVES: readonly WaveTemplate[] = [
  // Early morning ramp (05:45-07:25, clear before 08:00) + lunch/midday return (11:45-14:30)
  { weight: 0.11, outFrom: "01:45", outTo: "03:25", stay: ["210m", "270m"], backFrom: "07:45", backTo: "10:30" },
  // Late morning errands (09:15-11:45) + evening rush return (16:15-18:45)
  { weight: 0.25, outFrom: "05:15", outTo: "07:45", stay: ["240m", "300m"], backFrom: "12:15", backTo: "14:45" },
  // Midday core (11:45-14:45, putting 13:00 near 50% of 08:30) + evening peak return (16:45-19:15)
  { weight: 0.21, outFrom: "07:45", outTo: "10:45", stay: ["180m", "240m"], backFrom: "12:45", backTo: "15:15" },
  // Afternoon circulation (14:00-16:45) + evening return (19:00-22:00)
  { weight: 0.29, outFrom: "10:00", outTo: "12:45", stay: ["180m", "240m"], backFrom: "15:00", backTo: "18:00" },
  // Early evening out (18:15-20:45) + late evening / 22:10 return (21:15-00:15)
  { weight: 0.14, outFrom: "14:15", outTo: "16:45", stay: ["120m", "180m"], backFrom: "17:15", backTo: "20:15" },
];

/** Picks up to `limit` evenly spaced racks from a sorted sector slice, preferring OSM racks. */
function sampleHubs(ids: readonly string[], racks: Readonly<Record<string, RackInfo>>, limit: number): string[] {
  const osm = ids.filter((id) => racks[id]?.osm);
  const pool = osm.length >= limit ? osm : ids;
  if (pool.length <= limit) return [...pool];
  const out: string[] = [];
  for (let i = 0; i < limit; i++) out.push(pool[Math.floor(((i + 0.5) * pool.length) / limit)]!);
  return out;
}

/** Splits bike racks by azimuth around their median into up to 8 neighbourhood octants of well-spaced hub racks. */
export function rackQuadrants(racks: Readonly<Record<string, RackInfo>>): readonly (readonly string[])[] {
  const entries = Object.entries(racks).sort(([a, ra], [b, rb]) => ra.at[0] - rb.at[0] || ra.at[2] - rb.at[2] || a.localeCompare(b));
  if (entries.length < 4) return [entries.map(([id]) => id)];
  const count = entries.length >= 24 ? 8 : 4;
  const xs = entries.map(([, r]) => r.at[0]).sort((a, b) => a - b);
  const zs = entries.map(([, r]) => r.at[2]).sort((a, b) => a - b);
  const mx = xs[xs.length >> 1]!, mz = zs[zs.length >> 1]!;
  const ordered = [...entries].sort(([a, ra], [b, rb]) =>
    Math.atan2(ra.at[2] - mz, ra.at[0] - mx) - Math.atan2(rb.at[2] - mz, rb.at[0] - mx) || a.localeCompare(b));
  const sectors: string[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < ordered.length; i++) sectors[Math.floor((i * count) / ordered.length)]!.push(ordered[i]![0]);
  return sectors.filter((s) => s.length > 0).map((s) => sampleHubs(s, racks, count === 8 ? 3 : 6));
}

/** Picks two rotating hub racks from a sector so all corridors are ridden while keeping flow groups compact. */
function pairFrom(sector: readonly string[], slot: number): string[] {
  if (sector.length <= 2) return [...sector];
  const a = slot % sector.length;
  const b = (a + Math.floor(sector.length / 2)) % sector.length;
  return a === b ? [sector[a]!] : [sector[a]!, sector[b]!];
}

/**
 * Re-homes carved portal-starting rider cohorts onto rack-to-rack all-day cycling waves, keeping every cohort's
 * id and exact person count so population conservation and openCrowdDay time-shifting remain intact.
 */
export function rehomePortalRiders(
  portalRiders: readonly (readonly [string, SimCohort])[],
  racks: Readonly<Record<string, RackInfo>>,
): [string, SimCohort][] {
  const sectors = rackQuadrants(racks);
  const allRacks = sectors.flat();
  if (allRacks.length < 2) return portalRiders.map(([id, c]) => [id, c]);
  const ordered = [...portalRiders].sort(([a, ca], [b, cb]) => (cb.count ?? 0) - (ca.count ?? 0) || a.localeCompare(b));
  const waveLoad = ALL_DAY_WAVES.map(() => 0);
  const sectorLoad = sectors.map(() => 0);
  const sectorTurns = sectors.map(() => 0);
  const out: [string, SimCohort][] = [];
  for (const [id, cohort] of ordered) {
    let bestWave = 0;
    for (let i = 1; i < ALL_DAY_WAVES.length; i++) {
      if (waveLoad[i]! / ALL_DAY_WAVES[i]!.weight < waveLoad[bestWave]! / ALL_DAY_WAVES[bestWave]!.weight) bestWave = i;
    }
    let bestSector = 0;
    for (let i = 1; i < sectors.length; i++) if (sectorLoad[i]! < sectorLoad[bestSector]!) bestSector = i;
    const count = cohort.count ?? 0;
    waveLoad[bestWave] = waveLoad[bestWave]! + count;
    sectorLoad[bestSector] = sectorLoad[bestSector]! + count;
    const slot = sectorTurns[bestSector]!;
    sectorTurns[bestSector] = slot + 1;
    const wave = ALL_DAY_WAVES[bestWave]!;
    const origin = sectors.length >= 2 ? pairFrom(sectors[bestSector]!, slot) : allRacks;
    // Pair adjacent quadrants so rides cross central bikeways (~6-10 min average) without spanning corner to corner.
    const nextSector = sectors[(bestSector + 1) % sectors.length]!;
    const dest = sectors.length >= 2 ? pairFrom(nextSector, slot) : allRacks;
    const next: SimCohort = {
      ...cohort,
      start: "origin",
      anchors: { origin, dest },
      goals: [
        { at: "dest", not_before: { uniform: [wave.outFrom, wave.outTo] }, stay: { uniform: [wave.stay[0], wave.stay[1]] }, give_up: "2h" },
        { at: "origin", not_before: { uniform: [wave.backFrom, wave.backTo] }, stay: "0m", give_up: "2h" },
      ],
    };
    for (const key of ["group_size", "cohesion", "split", "rejoin"]) delete (next as Record<string, unknown>)[key];
    out.push([id, next]);
  }
  return out;
}
