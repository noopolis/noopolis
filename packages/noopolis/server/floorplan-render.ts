// Architectural 2D Floor Plan & Simulation Dynamics Renderer (SVG + optional PNG) for Noopolis runs.
import { execFile as execFileCb } from "node:child_process";
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { buildBehaviorTrace, type BehaviorTrace } from "@noopolis/model";

const execFile = promisify(execFileCb);

export interface FloorplanSummary {
  title: string; startClock: string; endClock: string; durationSec: number;
  agentsActive: number; agents: string[]; homes: string[]; venues: string[];
  roomMoves: number; speechLines: number; sameRoomArcs: number; encounterArcs: number; soloViolations: number;
  s1Deliberations: number; s2Deliberations: number; surpriseSpikes: number; remDreams: number; beliefRevisions: number;
  propUses: number; shopPicks: number; checkoutPayments: number; medianReplyLagSec: number | null;
}

interface Box { x: number; y: number; w: number; h: number }
interface Pt { x: number; y: number }
interface ArcPair { a: string; b: string; key: string; count: number }
interface Badge { code: "Z" | "S2" | "!" | "U" | "$"; color: string; count: number; tips: string[] }

const PALETTE = ["#38bdf8", "#fbbf24", "#34d399", "#fb7185", "#a78bfa", "#fb923c", "#a3e635", "#60a5fa", "#e879f9", "#2dd4bf"];
const HOME_ROOMS = ["bedroom", "bathroom", "kitchen", "living room"] as const;
const DIA_SECTIONS = ["produce", "dairy cold case", "bakery", "aisle 1", "aisle 2", "checkout"] as const;
const HOME_RULES: [RegExp, (typeof HOME_ROOMS)[number]][] = [[/bed|sleep/i, "bedroom"], [/bath|shower|toilet|sink/i, "bathroom"], [/kitchen|fridge|kettle|stove|pantry|table/i, "kitchen"]];
const DIA_RULES: [RegExp, (typeof DIA_SECTIONS)[number]][] = [
  [/produce|fruit|veg|verdura/i, "produce"], [/dairy|cold|milk|fridge|yogurt|butter/i, "dairy cold case"], [/bakery|bread|pan/i, "bakery"],
  [/aisle[\s-]*1|dry|pasta|noodle|yerba|lentil/i, "aisle 1"], [/aisle[\s-]*2|flour|oil|baking|tomato|cracker|pantry/i, "aisle 2"], [/check|till|register|pay|queue/i, "checkout"],
];
const CORRIDOR: Box = { x: 716, y: 86, w: 160, h: 740 };
const MONO = "ui-monospace,SFMono-Regular,Menlo,monospace";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const f1 = (n: number): string => n.toFixed(1);
const getOr = <K, V>(map: Map<K, V>, key: K, make: () => V): V => { const v = map.get(key); if (v !== undefined) return v; const n = make(); map.set(key, n); return n; };
const prettyPlace = (id: string): string => id === "dia-market" ? "Día supermarket" : id.replace(/^home-?/i, "Flat ").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
const isPassing = (p: string, r: string): boolean => p.startsWith("passing:") || /^(stairs|stairwell|landing|hallway|street|sidewalk)$/i.test(r);
const isDia = (p: string): boolean => p === "dia-market" || /dia|market|grocery|supermarket/i.test(p);
const isHome = (p: string, rs: Set<string>): boolean => /^home/i.test(p) || [...rs].some((r) => /bed|bath|kitchen|living/i.test(r));
const normHome = (r: string) => HOME_RULES.find(([re]) => re.test(r))?.[1] ?? "living room";
const normDia = (r: string) => DIA_RULES.find(([re]) => re.test(r))?.[1] ?? "produce";
const door = (x: number, y1: number, y2: number): string => `<line x1="${f1(x)}" y1="${f1(y1)}" x2="${f1(x)}" y2="${f1(y2)}" stroke="#0b1120" stroke-width="4"/><line x1="${f1(x)}" y1="${f1(y1)}" x2="${f1(x)}" y2="${f1(y2)}" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="3,3"/>`;
const shell = (x: number, y: number, w: number, h: number, hdr: number, title: string, id: string): string =>
  `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="6" fill="#111a2e" stroke="#475569" stroke-width="2.3"/><rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${hdr}" rx="6" fill="#1e293b"/><text x="${f1(x + 10)}" y="${f1(y + hdr - 9)}" fill="#f8fafc" font-size="12" font-weight="700">${esc(title)} <tspan fill="#64748b" font-size="10">(${esc(id)})</tspan></text>`;

function wallGap(x1: number, y1: number, x2: number, y2: number, ratio: number, gap: number): string {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  if (len <= gap + 8) return `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="#334155" stroke-width="1.8"/>`;
  const mid = len * ratio, a = Math.max(0, (mid - gap / 2) / len), b = Math.min(1, (mid + gap / 2) / len);
  const ax = f1(x1 + dx * a), ay = f1(y1 + dy * a), bx = f1(x1 + dx * b), by = f1(y1 + dy * b);
  return `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${ax}" y2="${ay}" stroke="#334155" stroke-width="1.8"/><line x1="${bx}" y1="${by}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="#334155" stroke-width="1.8"/><line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#64748b" stroke-width="1" stroke-dasharray="3,3" opacity="0.55"/>`;
}

function curvedArc(a: Pt, b: Pt, lift: number, color: string, dashed: boolean, label: string, tip: string): string {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / d) * lift, cy = my + (dx / d) * lift;
  const lx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x, ly = 0.25 * a.y + 0.5 * cy + 0.25 * b.y, w = Math.max(20, label.length * 6.5 + 10);
  return `<g><title>${esc(tip)}</title><path d="M ${f1(a.x)} ${f1(a.y)} Q ${f1(cx)} ${f1(cy)} ${f1(b.x)} ${f1(b.y)}" fill="none" stroke="${color}" stroke-width="${dashed ? 2.6 : 2.1}" stroke-linecap="round"${dashed ? ' stroke-dasharray="7,4"' : ""} opacity="0.92"/><rect x="${f1(lx - w / 2)}" y="${f1(ly - 8.5)}" width="${f1(w)}" height="17" rx="8.5" fill="#0b1120" stroke="${color}" stroke-width="1.4"/><text x="${f1(lx)}" y="${f1(ly + 3.5)}" text-anchor="middle" fill="${color}" font-size="10" font-weight="700" font-family="${MONO}">${esc(label)}</text></g>`;
}

function buildLayout(homes: string[], otherVenues: string[]): { rooms: Map<string, Box>; drawArch: string } {
  const rooms = new Map<string, Box>(), svg: string[] = [];
  // 1. Residential apartments (left block)
  const cols = homes.length <= 2 ? 1 : homes.length <= 6 ? 2 : 3, rows = Math.ceil(homes.length / cols), pad = 16;
  const uw = (668 - pad * (cols - 1)) / cols, uh = (740 - pad * (rows - 1)) / rows;
  homes.forEach((homeId, idx) => {
    const ux = 28 + (idx % cols) * (uw + pad), uy = 86 + Math.floor(idx / cols) * (uh + pad), ry = uy + 26, rh = uh - 26, hw = uw / 2, hh = rh / 2;
    svg.push(shell(ux, uy, uw, uh, 26, prettyPlace(homeId), homeId), door(ux + uw, ry + hh + 14, ry + hh + 42));
    svg.push(wallGap(ux + hw, ry, ux + hw, ry + hh, 0.55, 22), wallGap(ux + hw, ry + hh, ux + hw, ry + rh, 0.45, 24));
    svg.push(wallGap(ux, ry + hh, ux + hw, ry + hh, 0.6, 22), wallGap(ux + hw, ry + hh, ux + uw, ry + hh, 0.4, 24));
    HOME_ROOMS.forEach((rm, ri) => {
      const box: Box = { x: ux + (ri % 2) * hw, y: ry + Math.floor(ri / 2) * hh, w: hw, h: hh };
      rooms.set(`${homeId}/${rm}`, box);
      svg.push(`<text x="${f1(box.x + 8)}" y="${f1(box.y + 15)}" fill="#94a3b8" font-size="10.5" font-weight="600" letter-spacing="0.4">${rm.toUpperCase()}</text>`);
    });
  });
  // 2. Center corridor: Stairwell / Street
  const cx = CORRIDOR.x + CORRIDOR.w / 2;
  svg.push(`<rect x="${CORRIDOR.x}" y="${CORRIDOR.y}" width="${CORRIDOR.w}" height="${CORRIDOR.h}" rx="6" fill="#0f172a" stroke="#334155" stroke-width="2" stroke-dasharray="6,4"/><text x="${cx}" y="${CORRIDOR.y + 22}" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="700" letter-spacing="0.8">STAIRWELL / STREET</text>`);
  for (let i = 0; i < 11; i++) svg.push(`<line x1="${CORRIDOR.x + 26}" y1="${CORRIDOR.y + 44 + i * 16}" x2="${CORRIDOR.x + CORRIDOR.w - 26}" y2="${CORRIDOR.y + 44 + i * 16}" stroke="#1e293b" stroke-width="2"/>`);
  svg.push(`<text x="${cx}" y="${CORRIDOR.y + 240}" text-anchor="middle" fill="#64748b" font-size="9.5">STAIRS &amp; LANDING</text><line x1="${cx}" y1="${CORRIDOR.y + 270}" x2="${cx}" y2="${CORRIDOR.y + CORRIDOR.h - 24}" stroke="#334155" stroke-width="2" stroke-dasharray="12,10"/><text x="${cx}" y="${CORRIDOR.y + CORRIDOR.h - 10}" text-anchor="middle" fill="#64748b" font-size="9.5">STREET CORRIDOR</text>`);
  rooms.set("passing/stairs", { x: CORRIDOR.x + 8, y: CORRIDOR.y + 40, w: CORRIDOR.w - 16, h: 240 });
  rooms.set("passing/street", { x: CORRIDOR.x + 8, y: CORRIDOR.y + 300, w: CORRIDOR.w - 16, h: 420 });
  // 3. Right side: Día supermarket (6 sections) + other venues
  const rx = 896, rw = 676, diaH = otherVenues.length ? 488 : 740, dy = 86, hdr = 28, sh = (diaH - hdr) / 2, sw = rw / 3;
  svg.push(shell(rx, dy, rw, diaH, hdr, "Día supermarket", "dia-market"), door(rx, dy + hdr + 40, dy + hdr + 86));
  for (let c = 1; c < 3; c++) svg.push(wallGap(rx + c * sw, dy + hdr, rx + c * sw, dy + hdr + sh, 0.5, 36), wallGap(rx + c * sw, dy + hdr + sh, rx + c * sw, dy + diaH, 0.5, 36));
  svg.push(wallGap(rx, dy + hdr + sh, rx + rw, dy + hdr + sh, 0.5, 56));
  DIA_SECTIONS.forEach((sec, si) => {
    const box: Box = { x: rx + (si % 3) * sw, y: dy + hdr + Math.floor(si / 3) * sh, w: sw, h: sh };
    rooms.set(`dia-market/${sec}`, box);
    svg.push(`<rect x="${f1(box.x + 12)}" y="${f1(box.y + 26)}" width="${f1(box.w - 24)}" height="${f1(box.h - 38)}" rx="4" fill="#0f172a" stroke="#1e293b" stroke-width="1"/><text x="${f1(box.x + 10)}" y="${f1(box.y + 17)}" fill="#94a3b8" font-size="10.5" font-weight="700" letter-spacing="0.4">${sec.toUpperCase()}</text>`);
  });
  if (otherVenues.length) {
    const vy = 86 + diaH + 16, vh = 826 - vy, vw = (rw - 14 * (otherVenues.length - 1)) / otherVenues.length;
    otherVenues.forEach((v, vi) => {
      const vx = rx + vi * (vw + 14);
      rooms.set(`${v}/main`, { x: vx, y: vy + 26, w: vw, h: vh - 26 });
      svg.push(shell(vx, vy, vw, vh, 26, prettyPlace(v), v));
    });
  }
  return { rooms, drawArch: svg.join("\n") };
}

function parseRawWorld(rawText: string): { sayLineIds: Map<number, string>; heardByLine: Map<string, Set<string>> } {
  const sayLineIds = new Map<number, string>(), heardByLine = new Map<string, Set<string>>();
  let seq = 0;
  for (const line of rawText.split("\n")) {
    if (!line.trim()) continue;
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
    const ev = parsed as Record<string, unknown>;
    seq += 1;
    if (ev.kind === "say" && str(ev.line)) sayLineIds.set(seq, str(ev.line));
    if (ev.kind === "heard") {
      const lid = str(ev.line), ag = str(ev.agent), band = str(ev.band);
      if (lid && ag && (band === "clear" || band === "partial" || !band)) getOr(heardByLine, lid, () => new Set()).add(ag);
    }
  }
  return { sayLineIds, heardByLine };
}

function medianOf(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round(((s[m - 1]! + s[m]!) / 2) * 10) / 10;
}

/** Renders an architectural 2D floor plan SVG with movement trajectories, speech arcs, cognitive badges, and telemetry HUD. */
export async function renderRunFloorplanSvg(runDir: string, options: { title?: string } = {}): Promise<{ svg: string; summary: FloorplanSummary }> {
  const readOpt = (rel: string) => readFile(join(runDir, rel), "utf8").catch((err: NodeJS.ErrnoException) => (err.code === "ENOENT" ? "" : Promise.reject(err)));
  const [worldRaw, councilsRaw, manifestRaw] = await Promise.all([
    readFile(join(runDir, "organization/raw/noopolis/world.jsonl"), "utf8"),
    readOpt("organization/private/noopolis/councils.jsonl"),
    readOpt("manifest.json"),
  ]);
  const manifest = manifestRaw ? (JSON.parse(manifestRaw) as Record<string, unknown>) : null;
  const simSecondsPerTick = manifest && typeof manifest.simSecondsPerTick === "number" ? manifest.simSecondsPerTick : undefined;
  const runTitle = options.title ?? (manifest && typeof manifest.runId === "string" && manifest.runId.trim() ? manifest.runId.trim() : basename(runDir));

  const { sayLineIds, heardByLine } = parseRawWorld(worldRaw);
  const trace: BehaviorTrace = buildBehaviorTrace({ worldEvents: worldRaw, councils: councilsRaw, ...(simSecondsPerTick !== undefined ? { simSecondsPerTick } : {}) });

  const placeRooms = new Map<string, Set<string>>(), agentSet = new Set<string>();
  const track = (agent: string, place: string, room = "") => {
    if (agent) agentSet.add(agent);
    if (!place || place === "transit" || place.startsWith("passing:")) return;
    const set = getOr(placeRooms, place, () => new Set());
    if (room) set.add(room);
  };
  for (const s of trace.state) track(s.agent, s.place, s.room);
  for (const sp of trace.speech) track(sp.agent, sp.place, sp.room);
  for (const a of trace.action) track(a.agent, a.place, a.room || a.section);
  for (const m of trace.mind) track(m.kind === "pantry" ? "" : m.agent, m.place);

  const homes: string[] = [], otherVenues: string[] = [];
  let diaPlaceId = "dia-market";
  for (const [place, rset] of placeRooms) {
    if (isDia(place)) diaPlaceId = place;
    else if (isHome(place, rset)) homes.push(place);
    else otherVenues.push(place);
  }
  if (!homes.length) homes.push("home-default");

  const agents = [...agentSet].sort();
  const agentColor = new Map(agents.map((a, i) => [a, PALETTE[i % PALETTE.length]!]));
  const agentIdx = new Map(agents.map((a, i) => [a, i]));
  const { rooms, drawArch } = buildLayout(homes, otherVenues);

  const keyOf = (place: string, room: string): string => {
    if (place === "transit") return "passing/street";
    if (isPassing(place, room)) return /street|sidewalk/i.test(room || place) ? "passing/street" : "passing/stairs";
    if (isDia(place) || place === diaPlaceId) return `dia-market/${normDia(room)}`;
    if (homes.includes(place)) return `${place}/${normHome(room)}`;
    return rooms.has(`${place}/main`) ? `${place}/main` : `${homes[0]}/${normHome(room)}`;
  };
  const pointFor = (key: string, agent: string): Pt => {
    const box = rooms.get(key) ?? rooms.get(`${homes[0]}/living room`)!;
    const idx = agentIdx.get(agent) ?? (agent.charCodeAt(0) % Math.max(2, agents.length + 1));
    const angle = (idx / Math.max(2, agents.length)) * Math.PI * 2 - Math.PI / 3;
    return { x: box.x + box.w / 2 + Math.cos(angle) * Math.min(box.w * 0.27, 46), y: box.y + box.h * 0.54 + Math.sin(angle) * Math.min(box.h * 0.24, 34) };
  };

  // Where each body starts: asleep in the bedroom, else the room its first wake names. A resident who never stirs is in bed.
  const asleepAtStart = new Set(trace.asleepAtStart), startRoom = new Map<string, string>();
  for (const agent of agents) {
    const moved = trace.state.find((s) => s.agent === agent && s.kind !== "arrive" && s.kind !== "dwell");
    const sensed = trace.sense.find((s) => s.agent === agent);
    const stirred = moved ?? sensed ?? trace.action.find((a) => a.agent === agent) ?? trace.speech.find((sp) => sp.agent === agent);
    if (asleepAtStart.has(agent) || !stirred) startRoom.set(agent, "bedroom");
    else if (moved?.initial) startRoom.set(agent, moved.room);
    else if (sensed?.room && (!moved || (sensed.seq ?? 0) < (moved.seq ?? 0))) startRoom.set(agent, sensed.room);
  }

  // Trajectories, dwell halos & room timeline
  const timeline = new Map<string, { t: number; key: string }[]>(), trajectories = new Map<string, { key: string; pt: Pt; clock: string; dwell: number }[]>(), moveCounts = new Map<string, number>();
  const seenArrive = new Set<string>();
  let roomMoves = 0;
  for (const s of trace.state) {
    if (s.kind === "dwell" || s.kind === "go" || !s.agent) continue;
    const isInitial = s.kind === "arrive" && !seenArrive.has(s.agent);
    if (s.kind === "arrive") seenArrive.add(s.agent);
    const fallbackRoom = s.kind === "arrive" && !s.room && !s.spot
      ? (isDia(s.place) || s.place === diaPlaceId ? "checkout" : (isInitial && startRoom.get(s.agent)) || "living room")
      : (s.room || s.spot);
    const key = keyOf(s.place, fallbackRoom);
    getOr(timeline, s.agent, () => []).push({ t: s.t, key });
    if ((s.kind === "spot" && !s.initial) || s.kind === "arrive" || s.kind === "encounter") roomMoves += 1;
    const list = getOr(trajectories, s.agent, () => []), last = list.at(-1);
    if (last?.key === key) { last.dwell += 1; continue; }
    list.push({ key, pt: pointFor(key, s.agent), clock: s.clock, dwell: 1 });
    moveCounts.set(s.agent, (moveCounts.get(s.agent) ?? 0) + 1);
  }
  for (const se of trace.sense) if (se.agent && se.place) getOr(timeline, se.agent, () => []).push({ t: se.t, key: keyOf(se.place, se.room) });
  for (const list of timeline.values()) list.sort((a, b) => a.t - b.t);
  const roomAt = (agent: string, t: number, place: string): string => {
    const list = timeline.get(agent);
    if (!list?.length) return keyOf(place, "");
    let best = list[0]!.key;
    for (const item of list) { if (item.t <= t) best = item.key; else break; }
    return best;
  };

  // Speech arcs (green same-room, amber passing encounter, bright red dashed solo violation)
  const sameRoomPairs = new Map<string, ArcPair>(), encounterPairs = new Map<string, ArcPair>();
  const soloSpots = new Map<string, { agent: string; key: string; count: number; sample: string; faint: boolean }>();
  const speechCounts = new Map<string, number>(), speakersByRoom = new Map<string, Set<string>>(), replyLags: number[] = [];
  let soloViolations = 0;
  const bumpPair = (map: Map<string, ArcPair>, a: string, b: string, key: string) => {
    const [p1, p2] = [a, b].sort() as [string, string];
    getOr(map, `${p1}|${p2}|${key}`, () => ({ a: p1, b: p2, key, count: 0 })).count += 1;
  };
  for (const enc of trace.state) if (enc.kind === "encounter" && enc.agent && enc.withAgent) bumpPair(encounterPairs, enc.agent, enc.withAgent, keyOf(enc.place, enc.where ?? enc.room));
  for (const sp of trace.speech) if (sp.kind === "say") getOr(speakersByRoom, keyOf(sp.place, sp.room || sp.spot), () => new Set()).add(sp.agent);
  for (const sp of trace.speech) {
    speechCounts.set(sp.agent, (speechCounts.get(sp.agent) ?? 0) + 1);
    if (sp.kind !== "say") continue;
    if (sp.replyLagSec >= 0 && sp.replyLagSec <= 600) replyLags.push(sp.replyLagSec);
    const key = keyOf(sp.place, sp.room || sp.spot);
    if (sp.isSolo) {
      soloViolations += 1;
      getOr(soloSpots, `${sp.agent}|${key}|${sp.heardGist > 0}`, () => ({ agent: sp.agent, key, count: 0, sample: sp.text, faint: sp.heardGist > 0 })).count += 1;
      continue;
    }
    const lineId = sp.seq !== undefined ? sayLineIds.get(sp.seq) : undefined;
    const heard = [...(lineId ? heardByLine.get(lineId) ?? [] : [])].filter((l) => l !== sp.agent);
    const listeners = heard.length ? heard : [...(speakersByRoom.get(key) ?? [])].filter((l) => l !== sp.agent).slice(0, 1);
    for (const listener of listeners) bumpPair(key.startsWith("passing/") ? encounterPairs : sameRoomPairs, sp.agent, listener, key);
  }

  // Cognitive & bodily event badges inside exact rooms
  const roomBadges = new Map<string, Map<Badge["code"], Badge>>();
  const pushBadge = (key: string, code: Badge["code"], color: string, tip: string) => {
    const cur = getOr(getOr(roomBadges, key, () => new Map()), code, () => ({ code, color, count: 0, tips: [] }));
    cur.count += 1;
    if (cur.tips.length < 6) cur.tips.push(tip);
  };
  let s1Deliberations = 0, s2Deliberations = 0, surpriseSpikes = 0, remDreams = 0, beliefRevisions = 0, propUses = 0, shopPicks = 0, checkoutPayments = 0;
  for (const m of trace.mind) {
    if (m.kind === "dream") { remDreams += 1; pushBadge(keyOf(m.place, "bedroom"), "Z", "#818cf8", `${m.clock} ${m.agent} REM dream: ${m.text.slice(0, 80)}`); }
    else if (m.kind === "deliberation") {
      if ((m.mode || "s2") === "s1") s1Deliberations += 1;
      else { s2Deliberations += 1; pushBadge(roomAt(m.agent, m.t, m.place), "S2", "#c084fc", `${m.clock} ${m.agent} S2 [${m.winner}]: ${m.text.slice(0, 80)}`); }
    } else if (m.kind === "surprise" && (m.surpriseScore ?? 0) >= 0.45) { surpriseSpikes += 1; pushBadge(roomAt(m.agent, m.t, m.place), "!", "#f59e0b", `${m.clock} ${m.agent} surprise ${(m.surpriseScore ?? 0).toFixed(2)}: ${m.text.slice(0, 80)}`); }
    else if (m.kind === "belief_update") beliefRevisions += 1;
  }
  for (const a of trace.action) {
    if (a.verb === "use" && a.ok) { propUses += 1; pushBadge(keyOf(a.place, a.room || a.spot), "U", "#2dd4bf", `${a.clock} ${a.agent} use ${a.item || a.result}`); }
    else if (a.verb === "pick") { shopPicks += 1; pushBadge(keyOf(a.place, a.section || a.spot), "$", "#10b981", `${a.clock} ${a.agent} picked ${a.item} ($${a.amount})`); }
    else if (a.verb === "bank") { checkoutPayments += 1; pushBadge(keyOf(a.place, a.spot || "checkout"), "$", "#10b981", `${a.clock} ${a.agent} paid $${a.amount}`); }
  }

  // Render trajectories, speech arcs, room badges & bottom HUD
  const trajSvg = agents.flatMap((agent) => {
    const pts = trajectories.get(agent) ?? [], color = agentColor.get(agent) ?? "#38bdf8", out: string[] = [];
    for (const wp of pts) out.push(`<circle cx="${f1(wp.pt.x)}" cy="${f1(wp.pt.y)}" r="${Math.min(26, 12 + wp.dwell * 3)}" fill="${color}" fill-opacity="0.13"/>`);
    if (pts.length > 1) out.push(`<path d="${pts.map((p, i) => i === 0 ? `M ${f1(p.pt.x)} ${f1(p.pt.y)}` : `Q ${f1((pts[i - 1]!.pt.x + p.pt.x) / 2)} ${f1((pts[i - 1]!.pt.y + p.pt.y) / 2 - 12)} ${f1(p.pt.x)} ${f1(p.pt.y)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="2.2" stroke-opacity="0.82" stroke-linecap="round"/>`);
    pts.forEach((wp, i) => out.push(`<g><title>${esc(`${agent} #${i + 1} @ ${wp.clock} (${wp.key})`)}</title><circle cx="${f1(wp.pt.x)}" cy="${f1(wp.pt.y)}" r="7.5" fill="#0b1120" stroke="${color}" stroke-width="2"/><text x="${f1(wp.pt.x)}" y="${f1(wp.pt.y + 3)}" text-anchor="middle" fill="${color}" font-size="8.5" font-weight="700">${i + 1}</text></g>`));
    return out;
  });
  const arcsSvg = [
    ...[...sameRoomPairs.values()].map((p) => curvedArc(pointFor(p.key, p.a), pointFor(p.key, p.b), 22, "#22c55e", false, String(p.count), `Same-room talk: ${p.a} <-> ${p.b} (${p.count})`)),
    ...[...encounterPairs.values()].map((p) => curvedArc(pointFor(p.key, p.a), pointFor(p.key, p.b), 26, "#f59e0b", false, String(p.count), `Passing encounter: ${p.a} <-> ${p.b} (${p.count})`)),
    ...[...soloSpots.values()].map((s) => { const o = pointFor(s.key, s.agent); return curvedArc(o, { x: o.x + 56, y: o.y - 22 }, 28, "#ef4444", true, `! ${s.faint ? "GIST" : "SOLO"}${s.count > 1 ? "×" + s.count : ""}`, `${s.faint ? "Voice audible without words" : "No listener recorded"} for ${s.agent}: "${s.sample.slice(0, 70)}"`); }),
  ];
  const badgesSvg = [...roomBadges.entries()].flatMap(([key, map]) => {
    const box = rooms.get(key);
    return !box ? [] : [...map.values()].map((b, i) => {
      const bx = box.x + box.w - 18 - i * 32, by = box.y + box.h - 16, txt = b.count > 1 ? `${b.code}×${b.count}` : b.code, w = Math.max(24, txt.length * 6.5 + 8);
      return `<g><title>${esc(b.tips.join("\n"))}</title><rect x="${f1(bx - w / 2)}" y="${f1(by - 9)}" width="${f1(w)}" height="18" rx="9" fill="#0f172a" stroke="${b.color}" stroke-width="1.5"/><text x="${f1(bx)}" y="${f1(by + 3.5)}" text-anchor="middle" fill="${b.color}" font-size="9.5" font-weight="800" font-family="${MONO}">${esc(txt)}</text></g>`;
    });
  });

  const medianLag = medianOf(replyLags);
  const summary: FloorplanSummary = {
    title: runTitle, startClock: trace.startClock, endClock: trace.endClock, durationSec: trace.durationSec,
    agentsActive: agents.length, agents, homes, venues: [diaPlaceId, ...otherVenues],
    roomMoves, speechLines: trace.speech.length, sameRoomArcs: sameRoomPairs.size, encounterArcs: encounterPairs.size, soloViolations,
    s1Deliberations, s2Deliberations, surpriseSpikes, remDreams, beliefRevisions, propUses, shopPicks, checkoutPayments, medianReplyLagSec: medianLag,
  };
  const agentLegend = agents.slice(0, 10).map((a, i) => `<circle cx="${44 + Math.floor(i / 5) * 235}" cy="${888 + (i % 5) * 24}" r="5.5" fill="${agentColor.get(a) ?? "#38bdf8"}"/><text x="${56 + Math.floor(i / 5) * 235}" y="${892 + (i % 5) * 24}" fill="#e2e8f0" font-size="11.5" font-weight="600">${esc(a)} <tspan fill="#94a3b8" font-size="10">(${moveCounts.get(a) ?? 0}mv · ${speechCounts.get(a) ?? 0}sp)</tspan></text>`).join("\n");
  const kpis: [string, string, string][] = [
    ["Agents Active", String(summary.agentsActive), "#38bdf8"], ["Room Moves", String(roomMoves), "#e2e8f0"],
    ["Speech Lines", String(trace.speech.length), "#e2e8f0"], ["Solo/Cross-Wall Violations", String(soloViolations), soloViolations > 0 ? "#ef4444" : "#22c55e"],
    ["S1 / S2 Deliberations", `${s1Deliberations} / ${s2Deliberations}`, "#c084fc"], ["Surprise Spikes (>=0.45)", String(surpriseSpikes), "#f59e0b"],
    ["REM Dreams", String(remDreams), "#818cf8"], ["Belief Revisions", String(beliefRevisions), "#60a5fa"],
    ["Shop Picks", String(shopPicks), "#10b981"], ["Median Reply Lag", medianLag === null ? "n/a" : `${medianLag}s`, "#34d399"],
  ];
  const kpiSvg = kpis.map(([l, v, c], i) => `<text x="${972 + (i % 2) * 296}" y="${890 + Math.floor(i / 2) * 27}" fill="#94a3b8" font-size="11">${esc(l)}</text><text x="${1238 + (i % 2) * 296}" y="${890 + Math.floor(i / 2) * 27}" text-anchor="end" fill="${c}" font-size="12" font-weight="800" font-family="${MONO}">${esc(v)}</text>`).join("\n");

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1050" width="1600" height="1050" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,sans-serif">
  <defs><pattern id="g1" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M 25 0 L 0 0 0 25" fill="none" stroke="#162033" stroke-width="0.7"/></pattern><pattern id="g2" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="url(#g1)"/><path d="M 100 0 L 0 0 0 100" fill="none" stroke="#1e293b" stroke-width="1"/></pattern></defs>
  <rect width="1600" height="1050" fill="#0b1120"/><rect width="1600" height="1050" fill="url(#g2)"/>
  <rect x="0" y="0" width="1600" height="68" fill="#0f172a" stroke="#1e293b" stroke-width="1"/>
  <text x="28" y="31" fill="#f8fafc" font-size="18" font-weight="800" letter-spacing="0.4">NOOPOLIS 2D FLOOR PLAN &amp; DYNAMICS: ${esc(runTitle)}</text>
  <text x="28" y="52" fill="#94a3b8" font-size="11.5" font-family="${MONO}">${esc(trace.startClock)} → ${esc(trace.endClock)} (${Math.round(trace.durationSec / 60)}m sim) · ${agents.length} agents · ${homes.length} home(s)</text>
  <g id="architecture">${drawArch}</g><g id="trajectories">${trajSvg.join("\n")}</g><g id="speech-arcs">${arcsSvg.join("\n")}</g><g id="event-badges">${badgesSvg.join("\n")}</g>
  <g id="hud">
    <rect x="24" y="846" width="1552" height="186" rx="10" fill="#0f172a" stroke="#334155" stroke-width="1.6"/>
    <text x="44" y="870" fill="#cbd5e1" font-size="11.5" font-weight="700" letter-spacing="0.6">ACTIVE AGENTS &amp; TRAJECTORIES</text>${agentLegend}
    <line x1="528" y1="860" x2="528" y2="1018" stroke="#1e293b" stroke-width="1.2"/>
    <text x="548" y="870" fill="#cbd5e1" font-size="11.5" font-weight="700" letter-spacing="0.6">TALKING ARCS &amp; COGNITIVE BADGES</text>
    <line x1="548" y1="892" x2="594" y2="892" stroke="#22c55e" stroke-width="2.4"/><text x="604" y="896" fill="#cbd5e1" font-size="11">Same-room conversation (count)</text>
    <line x1="548" y1="916" x2="594" y2="916" stroke="#f59e0b" stroke-width="2.4"/><text x="604" y="920" fill="#cbd5e1" font-size="11">Stairwell / street passing encounter</text>
    <line x1="548" y1="940" x2="594" y2="940" stroke="#ef4444" stroke-width="2.4" stroke-dasharray="6,4"/><text x="604" y="944" fill="#fca5a5" font-size="11">Speech without intelligible words</text>
    <text x="548" y="974" fill="#818cf8" font-size="11" font-weight="700">[Z] REM Dream   <tspan fill="#c084fc">[S2] System 2 Thought</tspan>   <tspan fill="#f59e0b">[!] Surprise &gt;=0.45</tspan></text>
    <text x="548" y="998" fill="#2dd4bf" font-size="11" font-weight="700">[U] Home Prop Use   <tspan fill="#10b981">[$] Shelf Pick / Checkout Pay</tspan></text>
    <line x1="950" y1="860" x2="950" y2="1018" stroke="#1e293b" stroke-width="1.2"/>
    <text x="972" y="870" fill="#cbd5e1" font-size="11.5" font-weight="700" letter-spacing="0.6">SIMULATION TELEMETRY</text>${kpiSvg}
  </g>
</svg>`;
  return { svg, summary };
}

async function rasterizeSvgToPng(svgPath: string, pngPath: string): Promise<boolean> {
  await mkdir(dirname(pngPath), { recursive: true });
  try { await execFile("rsvg-convert", ["-w", "1600", "-o", pngPath, svgPath]); return true; } catch { /* fallback */ }
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  try {
    await access(chrome);
    await execFile(chrome, [
      "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1600,1050",
      "--default-background-color=ff0b1120", `--screenshot=${pngPath}`, `file://${svgPath}`,
    ]);
    await access(pngPath);
    return true;
  } catch { /* fallback to qlmanage */ }
  const tmp = await mkdtemp(join(tmpdir(), "noopolis-floorplan-"));
  try {
    await execFile("qlmanage", ["-t", "-s", "1600", "-o", tmp, svgPath]);
    const gen = join(tmp, basename(svgPath) + ".png");
    await access(gen);
    await copyFile(gen, pngPath);
    return true;
  } catch { return false; } finally { await rm(tmp, { recursive: true, force: true }); }
}

/** Writes the 2D floor plan SVG (and optional rasterized PNG via rsvg-convert or macOS qlmanage) for a run directory. */
export async function writeRunFloorplan(runDir: string, outSvgPath: string, outPngPath?: string): Promise<{ svgPath: string; pngPath?: string; summary: FloorplanSummary }> {
  const { svg, summary } = await renderRunFloorplanSvg(runDir);
  await mkdir(dirname(outSvgPath), { recursive: true });
  await writeFile(outSvgPath, svg + "\n", "utf8");
  if (!outPngPath) return { svgPath: outSvgPath, summary };
  const ok = await rasterizeSvgToPng(outSvgPath, outPngPath);
  return { svgPath: outSvgPath, ...(ok ? { pngPath: outPngPath } : {}), summary };
}
