// Moltnet wake routing with Go bridge semantics: sender filtering, per-room wake policies
// ("all" | "mentions" | "never" | "thread_only"), case-insensitive @handle/@agentId matching with
// representative mention inheritance for nested teams, message deduplication, and private room access guards.
import type { MoltnetTransport } from "./society-payload.ts";

export type WakePolicy = "all" | "mentions" | "never" | "thread_only";
export interface WakeTeam { id: string; handle?: string; parentId?: string; representative?: string }
export interface WakeRoomConfig { id: string; members: readonly string[]; policy?: WakePolicy; memberPolicies?: Readonly<Record<string, WakePolicy>>; private?: boolean }
export interface WakeMessage { room: string; agent: string; text: string; messageId?: string; threadId?: string; threadParticipants?: readonly string[]; tick?: number }
export interface WakeDelivery { recipient: string; room: string; sender: string; text: string; policy: WakePolicy; messageId?: string; threadId?: string; tick: number; reason: "all" | "mention" | "thread" }

export interface WakeRouterOptions {
  rooms: readonly WakeRoomConfig[]; handles?: Readonly<Record<string, string>> | ReadonlyMap<string, string>;
  teams?: readonly WakeTeam[]; representatives?: Readonly<Record<string, string>>;
  enforceAccess?: boolean; tokenAgents?: Readonly<Record<string, string>> | ReadonlyMap<string, string>;
  maxSeen?: number; onWake?: (wake: WakeDelivery) => void;
}

export class RoomAccessDeniedError extends Error {
  readonly room: string; readonly agent: string; readonly operation: "read" | "write";
  constructor(room: string, agent: string, operation: "read" | "write") {
    super(`Room access denied: "${agent || "anonymous"}" cannot ${operation} private room "${room}"`);
    this.name = "RoomAccessDeniedError"; this.room = room; this.agent = agent; this.operation = operation;
  }
}

export interface WakeRouter {
  route: (message: WakeMessage) => WakeDelivery[];
  assertCanWrite: (roomId: string, agentId: string) => void;
  assertCanRead: (roomId: string, agentId: string) => void;
  wrap: (transport: MoltnetTransport, tick?: () => number) => MoltnetTransport;
  reset: () => void;
}

const MENTION = /(?:^|[^\w@])@([a-z0-9][a-z0-9_-]*(?:[./][a-z0-9_-]+)*)/gi;
const norm = (value: string): string => value.trim().replace(/^@/, "").toLowerCase();
const rec = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? value as Record<string, unknown> : {});
const str = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const toEntries = (map?: Readonly<Record<string, string>> | ReadonlyMap<string, string>): [string, string][] =>
  !map ? [] : map instanceof Map ? [...map.entries()] : Object.entries(map);
const extractMentions = (text: string): string[] => [...text.matchAll(MENTION)].flatMap((match) => (match[1] ? [match[1].toLowerCase()] : []));

export function createWakeRouter(options: WakeRouterOptions): WakeRouter {
  const rooms = new Map(options.rooms.map((room) => [room.id, room]));
  const teamsById = new Map<string, WakeTeam>(), teamsByHandle = new Map<string, WakeTeam>();
  for (const team of options.teams ?? []) {
    teamsById.set(norm(team.id), team);
    if (team.handle) teamsByHandle.set(norm(team.handle), team);
  }
  const repMap = new Map(Object.entries(options.representatives ?? {}).map(([k, v]) => [norm(k), v]));
  const handleToAgents = new Map<string, string[]>();
  for (const [agentId, handle] of toEntries(options.handles)) {
    const key = norm(handle);
    if (key) handleToAgents.set(key, [...(handleToAgents.get(key) ?? []), agentId]);
  }
  const tokens = new Map(toEntries(options.tokenAgents));
  const maxSeen = Math.max(1, options.maxSeen ?? 10_000);
  const seen = new Set<string>(), threads = new Map<string, Set<string>>();

  const isTeam = (id: string): boolean => { const key = norm(id); return repMap.has(key) || teamsById.has(key) || teamsByHandle.has(key); };
  const resolveRep = (token: string, visited = new Set<string>()): string | undefined => {
    const key = norm(token);
    if (!key || visited.has(key)) return undefined;
    visited.add(key);
    const direct = repMap.get(key);
    if (direct) return isTeam(direct) ? resolveRep(direct, visited) : direct;
    for (let team = teamsByHandle.get(key) ?? teamsById.get(key); team; team = team.parentId ? teamsById.get(norm(team.parentId)) : undefined) {
      if (team.representative) return isTeam(team.representative) ? resolveRep(team.representative, visited) : team.representative;
      if (!team.parentId || visited.has(norm(team.parentId))) break;
      visited.add(norm(team.parentId));
    }
    return undefined;
  };
  const expandMembers = (room: WakeRoomConfig): string[] => {
    const out = new Set<string>();
    for (const member of room.members) {
      if (isTeam(member)) { const rep = resolveRep(member); if (rep) out.add(rep); }
      else out.add(member);
    }
    return [...out];
  };
  const checkAccess = (roomId: string, agentId: string, operation: "read" | "write"): void => {
    const room = rooms.get(roomId);
    if (!room || (room.private !== true && options.enforceAccess !== true)) return;
    if (!agentId || !expandMembers(room).includes(agentId)) throw new RoomAccessDeniedError(roomId, agentId, operation);
  };
  const resolveCaller = (call: object): string => {
    const token = str(rec(call)["token"]);
    return token ? tokens.get(token) ?? "" : "";
  };
  const rememberSeen = (key: string): boolean => {
    if (seen.has(key)) return false;
    seen.add(key);
    if (seen.size > maxSeen) { const first = seen.values().next().value; if (first !== undefined) seen.delete(first); }
    return true;
  };
  const threadKey = (roomId: string, threadId: string): string => roomId + "\0" + threadId;
  const noteThread = (roomId: string, threadId: string, who: readonly string[]): void => {
    const key = threadKey(roomId, threadId), set = threads.get(key) ?? new Set<string>();
    for (const id of who) if (id) set.add(id);
    threads.set(key, set);
  };

  const route = (message: WakeMessage): WakeDelivery[] => {
    checkAccess(message.room, message.agent, "write");
    const room = rooms.get(message.room);
    if (!room) return [];
    const eligible = expandMembers(room), byLower = new Map(eligible.map((id) => [id.toLowerCase(), id]));
    const mentioned = new Set<string>();
    for (const token of extractMentions(message.text)) {
      const byId = byLower.get(token);
      if (byId) mentioned.add(byId);
      for (const agentId of handleToAgents.get(token) ?? []) { const m = byLower.get(agentId.toLowerCase()); if (m) mentioned.add(m); }
      const rep = resolveRep(token), matchedRep = rep ? byLower.get(rep.toLowerCase()) : undefined;
      if (matchedRep) mentioned.add(matchedRep);
    }
    const threadId = str(message.threadId);
    const known = threadId ? new Set<string>([...(threads.get(threadKey(message.room, threadId)) ?? []), ...(message.threadParticipants ?? [])]) : undefined;
    if (threadId) noteThread(message.room, threadId, [message.agent, ...(message.threadParticipants ?? [])]);
    else if (message.messageId) noteThread(message.room, message.messageId, [message.agent]);

    const tick = message.tick ?? 0;
    const msgKey = message.messageId ? "id:" + message.messageId : "sig:" + message.room + "\0" + message.agent + "\0" + message.text + "\0" + tick;
    const wakes: WakeDelivery[] = [];
    for (const recipient of eligible) {
      if (recipient === message.agent) continue;
      const policy = room.memberPolicies?.[recipient] ?? room.policy ?? "mentions";
      let reason: WakeDelivery["reason"] | null = null;
      if (policy === "all") reason = "all";
      else if (policy === "mentions" && mentioned.has(recipient)) reason = "mention";
      else if (policy === "thread_only" && threadId) {
        if (known && known.size > 0) { if (known.has(recipient) || mentioned.has(recipient)) reason = mentioned.has(recipient) && !known.has(recipient) ? "mention" : "thread"; }
        else if (mentioned.size > 0) { if (mentioned.has(recipient)) reason = "mention"; }
        else reason = "thread";
      }
      if (!reason || !rememberSeen(recipient + "\0" + msgKey)) continue;
      const wake: WakeDelivery = { recipient, room: message.room, sender: message.agent, text: message.text, policy, tick, reason, ...(message.messageId && { messageId: message.messageId }), ...(threadId && { threadId }) };
      wakes.push(wake);
      options.onWake?.(wake);
    }
    return wakes;
  };

  const wrap = (transport: MoltnetTransport, tick?: () => number): MoltnetTransport => ({
    roomMessages: async (id, page, call) => { checkAccess(id, resolveCaller(call), "read"); return transport.roomMessages(id, page, call); },
    send: async (body, call) => {
      const obj = rec(body), caller = resolveCaller(call), declared = str(rec(obj["from"])["id"]) ?? "";
      const target = rec(obj["target"]), roomId = str(target["room_id"]) ?? "";
      const room = roomId ? rooms.get(roomId) : undefined;
      const guarded = !!room && (room.private === true || options.enforceAccess === true);
      if (guarded && (!caller || (declared && declared !== caller))) {
        throw new RoomAccessDeniedError(roomId, caller || declared, "write");
      }
      const from = caller || declared;
      if (roomId) checkAccess(roomId, from, "write");
      const delivered = await transport.send(body, call);
      const parts = obj["parts"], text = Array.isArray(parts) ? parts.map((part) => String(rec(part)["text"] ?? "")).join("") : "";
      if (roomId && from && text) {
        const res = rec(delivered);
        const messageId = str(obj["message_id"]) ?? str(obj["id"]) ?? str(res["message_id"]) ?? str(res["id"]);
        const threadId = str(target["thread_id"]) ?? str(obj["thread_id"]) ?? str(obj["threadId"]) ?? str(obj["reply_to"]) ?? str(obj["parent_id"]);
        const rawParticipants = obj["thread_participants"] ?? obj["threadParticipants"];
        const threadParticipants = Array.isArray(rawParticipants) ? rawParticipants.filter((entry): entry is string => typeof entry === "string") : undefined;
        route({ room: roomId, agent: from, text, tick: tick?.() ?? 0, ...(messageId && { messageId }), ...(threadId && { threadId }), ...(threadParticipants && { threadParticipants }) });
      }
      return delivered;
    },
  });

  return {
    route, wrap,
    assertCanWrite: (roomId, agentId) => checkAccess(roomId, agentId, "write"),
    assertCanRead: (roomId, agentId) => checkAccess(roomId, agentId, "read"),
    reset: () => { seen.clear(); threads.clear(); },
  };
}
