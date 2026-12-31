// Guards against baked city data files (traffic.json, transit.json) silently losing road links, nodes, lanes, lines or stops relative to main.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { packSessionTrafficRoad } from "../src/worlds/engines/street/layout/city-traffic-codec.ts";
import { cityDriveSide, resolveCityTrafficProfile } from "../src/worlds/engines/street/layout/city-traffic-config.ts";
import type { BakedCityTrafficFile } from "../src/worlds/engines/street/layout/city-traffic-format.ts";
import type { CityTransitFile } from "../src/worlds/engines/street/layout/city-transit-format.ts";
import { buildRoadRoutes } from "../src/worlds/engines/street/layout/street-traffic-routes.ts";

export interface DataDiffResult { ok: boolean; detail: string }

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

function gitShowJson<T>(ref: string, relPath: string, cwd = repoRoot): T | undefined {
  try {
    const out = execFileSync("git", ["show", `${ref}:${relPath}`], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return JSON.parse(out) as T;
  } catch {
    return undefined;
  }
}

function resolveMainRef(cwd = repoRoot): string | undefined {
  for (const ref of ["origin/main", "main"]) {
    try {
      execFileSync("git", ["rev-parse", "--verify", "--quiet", ref], { cwd, stdio: "ignore" });
      return ref;
    } catch { /* try next */ }
  }
  return undefined;
}

function laneCount(cityId: string, traffic: BakedCityTrafficFile): number {
  const profile = resolveCityTrafficProfile(cityId);
  if (!profile) return 0;
  const packed = packSessionTrafficRoad({
    cityId, profile,
    nodes: traffic.nodes as never, links: traffic.links as never,
    parking: [], depots: [], taxiRanks: [], signals: [], crossings: [],
    bikeLinks: [], tramOnlyLinks: [],
  }, traffic.scale, 0.75, 0.16);
  return buildRoadRoutes(packed, cityDriveSide(cityId)).routes.length;
}

/** Compares current vs baseline `traffic.json` and `transit.json` counts so a bake never drops links, nodes, lanes, lines or stops. */
export function compareCityDataCounts(
  cityId: string,
  baseTraffic: BakedCityTrafficFile | undefined,
  curTraffic: BakedCityTrafficFile | undefined,
  baseTransit: CityTransitFile | undefined,
  curTransit: CityTransitFile | undefined,
): DataDiffResult {
  const lost: string[] = [];
  const summary: string[] = [];
  if (baseTraffic) {
    if (!curTraffic) lost.push("traffic.json removed");
    else {
      const bLanes = laneCount(cityId, baseTraffic), cLanes = laneCount(cityId, curTraffic);
      const pairs: [string, number, number][] = [
        ["nodes", baseTraffic.nodes.length, curTraffic.nodes.length],
        ["links", baseTraffic.links.length, curTraffic.links.length],
        ["lanes", bLanes, cLanes],
        ["parking", baseTraffic.parking.length, curTraffic.parking.length],
        ["depots", baseTraffic.depots.length, curTraffic.depots.length],
        ["taxiRanks", baseTraffic.taxiRanks.length, curTraffic.taxiRanks.length],
        ["signals", baseTraffic.signals.length, curTraffic.signals.length],
        ["crossings", baseTraffic.crossings.length, curTraffic.crossings.length],
      ];
      for (const [k, b, c] of pairs) if (c < b) lost.push(`${k} ${b}->${c}`);
      summary.push(`links ${curTraffic.links.length}/${baseTraffic.links.length}, nodes ${curTraffic.nodes.length}/${baseTraffic.nodes.length}, lanes ${cLanes}/${bLanes}`);
    }
  }
  if (baseTransit) {
    if (!curTransit) lost.push("transit.json removed");
    else {
      const bStops = baseTransit.lines.reduce((n, l) => n + l.stops.length, 0);
      const cStops = curTransit.lines.reduce((n, l) => n + l.stops.length, 0);
      const bEnt = baseTransit.entrances?.length ?? 0, cEnt = curTransit.entrances?.length ?? 0;
      if (curTransit.lines.length < baseTransit.lines.length) lost.push(`lines ${baseTransit.lines.length}->${curTransit.lines.length}`);
      if (cStops < bStops) lost.push(`stops ${bStops}->${cStops}`);
      if (cEnt < bEnt) lost.push(`entrances ${bEnt}->${cEnt}`);
      summary.push(`lines ${curTransit.lines.length}/${baseTransit.lines.length}, stops ${cStops}/${bStops}`);
    }
  }
  if (lost.length) return { ok: false, detail: `lost vs main: ${lost.join(", ")}` };
  return { ok: true, detail: summary.join("; ") || "new city data" };
}

/** Compares the working tree's baked `traffic.json` and `transit.json` for `cityId` against `origin/main` (or `main`). */
export function compareCityDataWithMain(cityId: string, cwd = repoRoot): DataDiffResult {
  const ref = resolveMainRef(cwd);
  if (!ref) return { ok: true, detail: "main ref unavailable" };
  const relTraffic = `packages/registry/cities/${cityId}/traffic.json`;
  const relTransit = `packages/registry/cities/${cityId}/transit.json`;
  const readLocal = <T>(rel: string): T | undefined => {
    const p = `${cwd}/${rel}`;
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) as T : undefined;
  };
  return compareCityDataCounts(
    cityId,
    gitShowJson<BakedCityTrafficFile>(ref, relTraffic, cwd),
    readLocal<BakedCityTrafficFile>(relTraffic),
    gitShowJson<CityTransitFile>(ref, relTransit, cwd),
    readLocal<CityTransitFile>(relTransit),
  );
}
