import { CANVAS_LIMIT, COLORS, BUILDING_USES, GROUP_TYPES, children, entities, validTrip } from "./model-schema.js";
import { connection } from "./access.js";
import { architectureKits } from "./architecture-kits.js";
import { readPublicTransport } from "./public-transport.js";
import { readLocalTravelModes } from "./world-transport-modes.js";
import { normalizeForecast } from "./weather-package.js";
import { validRoadChange } from "./street-road-changes.js";

function validNewsReplay(replay) {
  const record = (v) => v && typeof v === "object" && !Array.isArray(v);
  const strings = (v) => Array.isArray(v) && v.length <= 8000 && v.every((x) => typeof x === "string");
  const day = (v) =>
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
        n.day < replay.cutoff &&
        strings(n.themes) &&
        [n.id, n.title, n.summary, n.publisher].every((v) => typeof v === "string") &&
        validToolUrl(n.url),
    ) &&
    Object.values(replay.forecasts).every(
      (f) =>
        record(f) &&
        typeof f.statement === "string" &&
        strings(f.themes) &&
        f.themes.length >= 1 &&
        f.themes.length <= 2 &&
        strings(f.evidence) &&
        typeof f.revealed === "boolean",
    )
  );
}

export function validateSociety(s) {
  const fail = () => {
    throw new Error("This file contains an invalid society design.");
  };
  const list = (value) => Array.isArray(value) && value.length <= 8000;
  const str = (v) => typeof v === "string";
  const key = (v) => str(v) && /^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
  if (!s || !list(s.teams) || !list(s.people) || !list(s.relations) || !str(s.description)) fail();
  if (s.liveWeather !== undefined) normalizeForecast(s.liveWeather);
  if (s.liveDecisions !== undefined && (!Array.isArray(s.liveDecisions) || s.liveDecisions.length > 10000)) fail();
  if (s.liveSession !== undefined) {
    const session = s.liveSession;
    readPublicTransport(s);
    readLocalTravelModes(s);
    if (!session || typeof session !== "object" || Array.isArray(session) ||
        (session.mode !== undefined && !["scripted", "weighted"].includes(session.mode)) ||
        (session.streetTraffic !== undefined && typeof session.streetTraffic !== "boolean") ||
        (session.weather !== undefined && typeof session.weather !== "boolean") ||
        (session.daylight !== undefined && typeof session.daylight !== "boolean") ||
        (session.canalRoutines !== undefined && typeof session.canalRoutines !== "boolean") ||
        (session.roadChanges !== undefined && (!Array.isArray(session.roadChanges) || !session.roadChanges.every(validRoadChange))) ||
        (session.chance !== undefined && (!Number.isFinite(session.chance) || session.chance < 0 || session.chance > 100)) ||
        (session.ticks !== undefined && (!Number.isSafeInteger(session.ticks) || session.ticks < 1 || session.ticks > 100000)) ||
        (session.startMinute !== undefined && (!Number.isFinite(session.startMinute) || session.startMinute < 0 || session.startMinute >= 1440)) ||
        (session.anchors !== undefined && (!session.anchors || typeof session.anchors !== "object" || Array.isArray(session.anchors) ||
          !Object.values(session.anchors).every(value => str(value) && value.length <= 160)))) fail();
  }
  if (s.newsReplay !== undefined && !validNewsReplay(s.newsReplay)) fail();
  const nodes = entities(s);
  const ids = new Set(nodes.map((n) => n?.id));
  if (ids.size !== nodes.length || nodes.some((n) => !n || !key(n.id) || !str(n.name) || !n.name.trim())) fail();
  if (s.outdoorPlaces !== undefined) {
    if (!list(s.outdoorPlaces)) fail();
    const used = new Set(ids);
    for (const spot of s.outdoorPlaces) {
      if (!spot || spot.kind !== "park" || !key(spot.id) || used.has(spot.id) || !str(spot.name) || !spot.name.trim() ||
        (spot.district !== s.id && !s.teams.some(t => t.id === spot.district))) fail();
      used.add(spot.id);
    }
  }
  for (const node of nodes) {
    if ([node.prompt, node.soul, node.seed].some((v) => v !== undefined && !str(v))) fail();
    if (node.toolsets !== undefined) {
      if (!list(node.toolsets)) fail();
      for (const a of node.toolsets) {
        if (!a || !str(a.id) || !str(a.name) || (a.notes !== undefined && !str(a.notes)) || !list(a.connections))
          fail();
        a.connections.forEach(connection);
      }
    }
    if (
      node.memory !== undefined &&
      (!list(node.memory) || node.memory.some((b) => !b || !/^[A-Za-z0-9_-]+$/.test(b.id) || !b.store?.kind))
    )
      fail();
    if (node.networks !== undefined && !list(node.networks)) fail();
    for (const pos of [node.position, node.overviewPosition])
      if (pos !== undefined && (!pos || ![pos.x, pos.y].every((v) => Number.isFinite(v) && Math.abs(v) <= CANVAS_LIMIT)))
        fail();
  }
  const teamIds = new Set(s.teams.map((t) => t.id));
  if ([s, ...s.teams].some(node => node.cityArchitecture !== undefined &&
    (typeof node.cityArchitecture !== "string" || !Object.hasOwn(architectureKits, node.cityArchitecture)))) fail();
  if (s.cityLandscape !== undefined && !["park", "canal"].includes(s.cityLandscape)) fail();
  for (const t of s.teams) {
    if (t.cityDistrict !== undefined && (!teamIds.has(t.cityDistrict) || t.cityDistrict === t.id)) fail();
    if (t.buildingUse !== undefined && (!str(t.buildingUse) || !Object.hasOwn(BUILDING_USES, t.buildingUse))) fail();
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
      parent = s.teams.find((v) => v.id === parent).parentId;
    }
  }
  for (const p of s.people) {
    if (p.householdRole !== undefined && !["adult", "child"].includes(p.householdRole)) fail();
    const runtime = typeof p.runtime === "object" ? p.runtime?.name : p.runtime;
    if (p.runtime !== undefined && (typeof runtime !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(runtime))) fail();
    if (runtime === "scripted-voice") {
      const lines = p.runtime?.options?.lines;
      if (!list(lines) || !lines.length || lines.some((line) => !str(line) || !line.trim() || /[\r\n]/u.test(line))) fail();
    }
    if (
      p.disabledTools !== undefined &&
      (!p.disabledTools ||
        typeof p.disabledTools !== "object" ||
        Array.isArray(p.disabledTools) ||
        Object.values(p.disabledTools).some((v) => !list(v) || v.some((t) => !str(t))))
    )
      fail();
    if (
      (p.trips !== undefined &&
        (!list(p.trips) || !p.trips.every(validTrip) || new Set(p.trips.map((t) => t.id)).size !== p.trips.length)) ||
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
    for (const tool of p.tools)
      if (!tool || !str(tool.name) || !/^[a-z][a-z0-9_-]*$/.test(tool.name) || !validToolUrl(tool.url)) fail();
  }
  for (const t of s.teams) if (t.mode === "hierarchical" && !children(s, t.id).some((n) => n.id === t.leadId)) fail();
  const ties = new Set();
  for (const r of s.relations) {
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
      !str(r.note)
    )
      fail();
    ties.add(r.id);
  }
  return s;
}

export function validToolUrl(value) {
  try {
    const u = new URL(value);
    return ["http:", "https:"].includes(u.protocol) && !u.username && !u.password;
  } catch {
    return false;
  }
}
