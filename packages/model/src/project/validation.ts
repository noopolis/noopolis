import { CANVAS_LIMIT, COLORS, BUILDING_USES, GROUP_TYPES, children, entities, validTrip } from "./model-schema.ts";
import { connection } from "./access.ts";
import { validMindParts } from "./inner-mind.ts";
import { checkWorldAxes } from "../world/districts.ts";
import { readPublicTransport } from "./public-transport.ts";
import { readLocalTravelModes } from "./world-transport-modes.ts";
import { normalizeForecast } from "./weather-package.ts";
import { validRoadChange } from "./street-road-changes.ts";
import { societySchema, type Society } from "./schema.ts";
import { checkCivics } from "../civics/civics-rules.ts";
import { validatePopulation } from "../population/validate.ts";
import { migrateNetworks } from "../bundles/bundle-migration.ts";
import { dynamicsIssues, sceneDynamicsSchema } from "./scene-dynamics.ts";
import { settleBodies } from "./agent-body.ts";
import { bodyLook, isBodyLookId } from "../skins/body-looks.ts";
import { cameraProblems, cameraServiceSchema } from "./cameras.ts";

type Loose = Record<string, unknown>;

function validNewsReplay(replay: unknown): boolean {
  const record = (v: unknown): v is Loose => !!v && typeof v === "object" && !Array.isArray(v);
  const strings = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 8000 && v.every((x) => typeof x === "string");
  const day = (v: unknown): v is string =>
    typeof v === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().startsWith(v);
  if (
    !record(replay) ||
    typeof replay.edition !== "string" ||
    !day(replay.cutoff) ||
    !strings(replay.leaders) ||
    !record(replay.interests) ||
    !Object.values(replay.interests).every(strings) ||
    !record(replay.forecasts) ||
    !Array.isArray(replay.archive) ||
    !replay.archive.length ||
    replay.archive.length > 8000
  )
    return false;
  return (
    replay.archive.every(
      (n) =>
        record(n) &&
        day(n.day) &&
        n.day < String(replay.cutoff) &&
        strings(n.themes) &&
        [n.id, n.title, n.summary, n.publisher].every((v) => typeof v === "string") &&
        validToolUrl(n.url),
    ) &&
    Object.values(replay.forecasts).every(
      (f) =>
        record(f) &&
        typeof f.statement === "string" &&
        strings(f.themes) &&
        (f.themes as string[]).length >= 1 &&
        (f.themes as string[]).length <= 2 &&
        strings(f.evidence) &&
        typeof f.revealed === "boolean",
    )
  );
}

// Checks a design read from a file, storage or the folder API and returns it, typed.
// The hand-written rules give friendly messages; the schema then confirms the shape.
export function validateSociety(input: unknown): Society {
  const s = input as Society;
  const fail: () => never = () => {
    throw new Error("This file contains an invalid society design.");
  };
  const list = (value: unknown): value is unknown[] => Array.isArray(value) && value.length <= 8000;
  const str = (v: unknown): v is string => typeof v === "string";
  const key = (v: unknown): v is string => str(v) && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
  if (!s || !list(s.teams) || !list(s.people) || !list(s.relations) || !str(s.description)) fail();
  if (s.liveWeather !== undefined) normalizeForecast(s.liveWeather);
  if (s.cameras !== undefined) {
    const parsed = cameraServiceSchema.safeParse(s.cameras);
    if (!parsed.success || cameraProblems(s).length) fail();
  }
  if (s.liveDecisions !== undefined && (!Array.isArray(s.liveDecisions) || s.liveDecisions.length > 10000)) fail();
  if (s.liveSession !== undefined) {
    const session: Loose = s.liveSession;
    readPublicTransport(s);
    readLocalTravelModes(s);
    if (!session || typeof session !== "object" || Array.isArray(session) ||
        (session.mode !== undefined && !["scripted", "weighted"].includes(String(session.mode))) ||
        (session.accidents !== undefined && typeof session.accidents !== "boolean") ||
        (session.streetTraffic !== undefined && typeof session.streetTraffic !== "boolean") ||
        (session.weather !== undefined && typeof session.weather !== "boolean") ||
        (session.daylight !== undefined && typeof session.daylight !== "boolean") ||
        (session.roadChanges !== undefined && (!Array.isArray(session.roadChanges) || !session.roadChanges.every((change) => validRoadChange(change)))) ||
        (session.chance !== undefined && (!Number.isFinite(session.chance) || Number(session.chance) < 0 || Number(session.chance) > 100)) ||
        (session.ticks !== undefined && (!Number.isSafeInteger(session.ticks) || Number(session.ticks) < 1 || Number(session.ticks) > 100000)) ||
        (session.startMinute !== undefined && (!Number.isFinite(session.startMinute) || Number(session.startMinute) < 0 || Number(session.startMinute) >= 1440)) ||
        (session.anchors !== undefined && (!session.anchors || typeof session.anchors !== "object" || Array.isArray(session.anchors) ||
          !Object.values(session.anchors).every(value => str(value) && value.length <= 160)))) fail();
  }
  if (s.newsReplay !== undefined && !validNewsReplay(s.newsReplay)) fail();
  const nodes: Loose[] = entities(s);
  const ids = new Set(nodes.map((n) => n?.id));
  if (ids.size !== nodes.length || nodes.some((n) => !n || !key(n.id) || !str(n.name) || !n.name.trim())) fail();
  if (s.outdoorPlaces !== undefined) {
    if (!list(s.outdoorPlaces)) fail();
    const used = new Set(ids);
    for (const spot of s.outdoorPlaces as (Loose | null)[]) {
      if (!spot || spot.kind !== "park" || !key(spot.id) || used.has(spot.id) || !str(spot.name) || !spot.name.trim() ||
        (spot.district !== s.id && !s.teams.some(t => t.id === spot.district))) fail();
      used.add(spot.id);
    }
  }
  for (const node of nodes) {
    if ([node.prompt, node.soul, node.seed].some((v) => v !== undefined && !str(v))) fail();
    if (node.toolsets !== undefined) {
      if (!list(node.toolsets)) fail();
      for (const a of node.toolsets as (Loose | null)[]) {
        if (!a || !str(a.id) || !str(a.name) || (a.notes !== undefined && !str(a.notes)) || !list(a.connections))
          fail();
        a.connections.forEach((c) => connection(c as Loose));
      }
    }
    if (
      node.memory !== undefined &&
      (!list(node.memory) || (node.memory as (Loose | null)[]).some((b) => !b || !/^[A-Za-z0-9_-]+$/.test(String(b.id)) || !(b.store as Loose | undefined)?.kind))
    )
      fail();
    if (node.networks !== undefined && !list(node.networks)) fail();
    for (const pos of [node.position, node.overviewPosition] as (Loose | undefined)[])
      if (pos !== undefined && (!pos || ![pos.x, pos.y].every((v) => Number.isFinite(v) && Math.abs(Number(v)) <= CANVAS_LIMIT)))
        fail();
  }
  const teamIds = new Set(s.teams.map((t) => t.id));
  if (s.dynamics !== undefined) {
    s.dynamics = sceneDynamicsSchema.parse(s.dynamics);
    const problems = dynamicsIssues(s.dynamics, s.liveSession, [...teamIds, ...(s.outdoorPlaces ?? []).map(p => p.id)], [...ids].filter((id): id is string => typeof id === "string"));
    if (problems.length) throw Error(problems.map(i => i.path + " " + i.message + " " + i.fix).join("\n"));
  }
  checkWorldAxes(s, nodes);
  if (s.cityLandscape !== undefined && !["park", "canal"].includes(s.cityLandscape)) fail();
  for (const t of s.teams) {
    if (t.cityDistrict !== undefined && (!teamIds.has(t.cityDistrict) || t.cityDistrict === t.id)) fail();
    if (t.buildingUse !== undefined && (!str(t.buildingUse) || !Object.hasOwn(BUILDING_USES, t.buildingUse))) fail();
    if (t.mapAt !== undefined && (!Array.isArray(t.mapAt) || t.mapAt.length !== 2 ||
      !Number.isFinite(t.mapAt[0]) || Math.abs(t.mapAt[0]) > 90 || !Number.isFinite(t.mapAt[1]) || Math.abs(t.mapAt[1]) > 180)) fail();
  }
  if (s.projectType !== undefined && !["society", "organization", "team"].includes(s.projectType)) fail();
  if (s.projectType === "team" || s.projectType === "organization") {
    const root = s.teams.find((t) => t.id === s.rootGroupId);
    if (
      !root ||
      root.parentId !== null ||
      s.teams.some((t) => t !== root && !t.parentId) ||
      s.people.some((p) => !p.teamIds?.length)
    )
      fail();
  } else if (s.rootGroupId !== undefined) fail();
  for (const t of s.teams) {
    if (
      (t.groupType !== undefined && !GROUP_TYPES.includes(t.groupType)) ||
      (t.mapSymbol !== undefined && !str(t.mapSymbol)) ||
      !COLORS.includes(t.color) ||
      !["swarm", "hierarchical"].includes(t.mode) ||
      !str(t.dynamics) ||
      !str(t.description) ||
      (t.parentId !== null && !teamIds.has(t.parentId))
    )
      fail();
    const seen = new Set([t.id]);
    let parent = t.parentId;
    while (parent) {
      if (seen.has(parent)) fail();
      seen.add(parent);
      parent = s.teams.find((v) => v.id === parent)?.parentId ?? null;
    }
  }
  for (const p of s.people) {
    if (p.householdRole !== undefined && !["adult", "teen", "child"].includes(p.householdRole)) fail();
    const mind: unknown = p.mind;
    if (mind !== undefined && (!mind || typeof mind !== "object" || Array.isArray(mind) ||
        Object.keys(mind).some((k) => !["body", "rules", "voice", "parts", "model"].includes(k)) ||
        (p.mind?.parts !== undefined && !validMindParts(p.mind.parts)) ||
        (p.mind?.model !== undefined && (!str(p.mind.model) || p.mind.model.length > 240)) ||
        (p.mind?.body !== undefined && !["mechanical", "llm"].includes(p.mind.body)) ||
        (p.mind?.rules !== undefined && !["deterministic", "stochastic"].includes(p.mind.rules)) ||
        (p.mind?.voice !== undefined && typeof p.mind.voice !== "boolean"))) fail();
    const runtime: unknown = typeof p.runtime === "object" ? p.runtime?.name : p.runtime;
    if (p.runtime !== undefined && (typeof runtime !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(runtime))) fail();
    if (runtime === "scripted-voice") {
      const lines: unknown = typeof p.runtime === "object" ? p.runtime.options?.lines : undefined;
      if (!list(lines) || !lines.length || lines.some((line) => !str(line) || !line.trim() || /[\r\n]/u.test(line))) fail();
    }
    if (
      p.disabledTools !== undefined &&
      (!p.disabledTools ||
        typeof p.disabledTools !== "object" ||
        Array.isArray(p.disabledTools) ||
        Object.values(p.disabledTools as Loose).some((v) => !list(v) || v.some((t) => !str(t))))
    )
      fail();
    if (
      (p.trips !== undefined &&
        (!list(p.trips) || !p.trips.every((trip) => validTrip(trip as Loose)) || new Set(p.trips.map((t) => t.id)).size !== p.trips.length)) ||
      (p.portrait !== undefined && (!Number.isInteger(p.portrait) || p.portrait < -1 || p.portrait > 8)) ||
      (p.traits !== undefined && (!list(p.traits) || p.traits.some((t) => !str(t)))) ||
      !list(p.teamIds) ||
      (p.toolContext !== undefined && p.toolContext !== "@none" && !p.teamIds.includes(p.toolContext)) ||
      p.teamIds.some((id) => !teamIds.has(id)) ||
      new Set(p.teamIds).size !== p.teamIds.length ||
      ![p.role, p.story, p.goal, p.instructions].every(str) ||
      !(p.mnemeId == null || str(p.mnemeId)) ||
      !list(p.tools)
    )
      fail();
    for (const tool of p.tools as (Loose | null)[])
      if (!tool || !str(tool.name) || !/^[a-z][a-z0-9_-]*$/.test(tool.name) || !validToolUrl(tool.url)) fail();
  }
  for (const t of s.teams) if (t.mode === "hierarchical" && !children(s, t.id).some((n) => n.id === t.leadId)) fail();
  const ties = new Set();
  for (const r of s.relations as (Loose | null)[]) {
    if (
      !r ||
      !key(r.id) ||
      ties.has(r.id) ||
      !ids.has(r.from) ||
      !ids.has(r.to) ||
      r.from === s.id ||
      r.to === s.id ||
      r.from === r.to ||
      !str(r.type) ||
      !r.type.trim() ||
      !str(r.note) ||
      (r.strength !== undefined && (!Number.isInteger(r.strength) || Number(r.strength) < 1 || Number(r.strength) > 5))
    )
      fail();
    ties.add(r.id);
  }
  checkCivics(s);
  if (s.populationSettings !== undefined) validatePopulation(s.populationSettings);
  migrateNetworks(s);
  if (!societySchema.safeParse(s).success) fail();
  settleBodies(s);
  if ([s.sceneRenderer, s.worldLayout].some((city) => city === "pompeii" || city === "rome")) {
    const isRobotLook = (look: string): boolean => look === "robots" || (isBodyLookId(look) && bodyLook(look).family === "robots");
    const mix = s.bodyLooks?.mix;
    if (!mix || mix.some((entry) => isRobotLook(entry.look))) {
      const kept = (mix ?? []).filter((entry) => entry.share > 0 && !isRobotLook(entry.look));
      const total = kept.reduce((sum, entry) => sum + entry.share, 0);
      s.bodyLooks = {
        mix: total > 0
          ? kept.map((entry) => ({ look: entry.look, share: kept.length === 1 ? 1 : Number((entry.share / total).toFixed(4)) }))
          : [{ look: "people", share: 1 }],
      };
    }
    for (const p of s.people) {
      if (p.bodyLook && isRobotLook(p.bodyLook)) delete p.bodyLook;
    }
  }
  return s;
}

export function validToolUrl(value: unknown): boolean {
  try {
    const u = new URL(String(value));
    return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password;
  } catch {
    return false;
  }
}
