// Agents who want to walk together, two or more, step out on the same tick. A departure waits at the door for a few seconds
// while the others decide, and every hold ends by itself: joined, declined or timed out. Nobody is ever walked by someone else.
import type { WorldView } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

export const HOLD_WINDOW_SEC = 15;
const CROSS_FLOOR_WINDOW_SEC = 20;
const RENDEZVOUS_WINDOW_SEC = 55;
const FLOOR_DIFF_M = 0.8;
const LANDING_REACH_M = 1.1;

interface Hold {
  to: string; from: string;
  /** Everyone this trip is with: those it was asked of and those who said yes. */
  withIds: readonly string[];
  /** Who was asked and has not answered, each with the invitation's number. */
  pending: Map<string, number>;
  heldAtSec: number; expiresAtSec: number;
  /** When set, hold at this floor until `above`, coming down the stairs, reaches `y`. */
  stairs?: { above: string; y: number } | undefined;
}

/** `withId` is the first of `withIds`: who is waited for, or who comes along. */
export interface CompanionGo { held: boolean; synced?: boolean; withId?: string; withIds?: readonly string[]; rendezvous?: boolean }

export interface CompanionDeps {
  world: Pick<World, "placeOf" | "places" | "sleeping" | "of" | "state" | "nameOf" | "handles" | "log" | "bodyOf" | "fixed" | "walkingTo">;
  view?: Pick<WorldView, "where"> | undefined;
  wake: (agent: string, why: string) => void;
  /** Sends an agent on its way, with the others on the same trip. `atOnce` leaves this tick, else its own turn may finish first. */
  dispatchGo: (agent: string, to: string, atOnce: boolean, withIds?: readonly string[]) => void;
}

const plain = (text: string): string => text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

export { clockSec } from "./society-walking-party.ts";

export interface ParsedGo { placeQuery: string; companionId?: string; companionIds?: string[] }

/** Reads "Día supermarket with @tomas and @alma" or "with @tomas". Only real agents' names count, every one of them, so a
 * place called "Room with a view" stays whole. */
export function parseCompanionGo(rawTo: string, who: (name: string) => string | undefined): ParsedGo {
  const raw = rawTo.trim();
  const agentOf = (text: string): string | undefined => {
    const name = text.trim().replace(/[.,!?]+$/, "");
    return who(name) ?? (name.startsWith("@") ? who(name.split(/[\s,]/)[0] ?? "") : undefined);
  };
  const agentsOf = (text: string): string[] => {
    const ids = text.split(/\s*[,&]\s*|\s+and\s+/i).map((name) => name.replace(/^and\s+/i, "")).filter((name) => /[^\s.,!?]/.test(name)).map(agentOf);
    return ids.every((id) => id !== undefined) ? [...new Set(ids)] : [];
  };
  const found = (placeQuery: string, companionIds: string[]): ParsedGo => ({ placeQuery, companionId: companionIds[0]!, companionIds });
  const alone = /^(?:(?:go |walk )?(?:together )?with|alongside|follow(?:ing)?)\s+(.+)$/i.exec(raw)?.[1] ?? (raw.startsWith("@") ? raw : undefined);
  const follow = alone ? agentsOf(alone) : [];
  if (follow.length) return found("", follow);
  const [, place, names] = /^(.*\S)\s+(?:with|alongside)\s+(.+)$/i.exec(raw) ?? [];
  const along = place && names ? agentsOf(names) : [];
  return place && along.length ? found(place.replace(/\s+together$/i, ""), along) : { placeQuery: raw };
}

const inWords = (names: readonly string[]): string => (names.length > 1 ? names.slice(0, -1).join(", ") + " and " : "") + (names.at(-1) ?? "");

export function createCompanionSync({ world, view, wake, dispatchGo }: CompanionDeps) {
  const holds = new Map<string, Hold>();
  // Only someone actually told about a trip can follow by name alone.
  const notices = new Map<string, { to: string; heard: Set<string> }>();
  // The people actually named by each resident. Sharing a departure
  // does not add another person's friends to one's own request.
  const choices = new Map<string, { to: string; peers: readonly string[] }>();
  /** Who was just sent off, until the world shows them walking. */
  const leaving = new Map<string, { to: string; from: string | undefined; atSec: number }>();
  /** The last invitation made before each agent's current turn began: a turn answers only the invitations it could see. */
  const turnSeq = new Map<string, number>();
  let seq = 0, clock = 0;

  const placeId = (id: string): string | undefined => world.placeOf(id)?.id;
  const buildingOf = (place: string | undefined): string | undefined => (place ? world.places.get(place)?.building : undefined);
  const sameBuilding = (a: string | undefined, b: string | undefined): boolean =>
    Boolean(a && b && (a === b || (buildingOf(a) !== undefined && buildingOf(a) === buildingOf(b))));
  const heightOf = (id: string): number | undefined => view?.where(id).y;
  const originOf = (id: string): string | undefined => view?.where(id).from ?? leaving.get(id)?.from ?? placeId(id);
  const depart = (id: string, to: string, atOnce: boolean, along: readonly string[] = []): void => {
    holds.delete(id);
    if (notices.get(id)?.to !== to) notices.delete(id);
    leaving.set(id, { to, from: placeId(id), atSec: clock });
    const withIds = [...new Set(along)].filter((other) => other !== id && choices.get(id)?.peers.includes(other)).sort();
    if (withIds.length) choices.set(id, { to, peers: withIds });
    else choices.delete(id);
    dispatchGo(id, to, atOnce, withIds.length ? withIds : undefined);
  };
  const leavingFor = (id: string): string | undefined => {
    const gone = leaving.get(id);
    return gone && gone.from === placeId(id) && clock >= gone.atSec && clock - gone.atSec < HOLD_WINDOW_SEC ? gone.to : undefined;
  };
  const headingTo = (id: string): string | undefined => world.walkingTo(id) ?? leavingFor(id);
  const namedBy = (other: string, id: string, to: string) => {
    const trip = choices.get(other);
    return trip?.to === to && trip.peers.includes(id);
  };
  /** Someone in the same place or apartment block who can still make up their own mind to come along. */
  const canJoin = (id: string, other: string): boolean =>
    other !== id && sameBuilding(placeId(id), placeId(other)) && !world.sleeping(other)
    && world.bodyOf(other) === "llm" && !world.fixed(other) && !headingTo(other);
  const waitsFor = (other: string, id: string): boolean => {
    const words = plain(world.of(other).waitingFor ?? "").split(/[^a-z0-9]+/);
    return [world.handles.get(id), plain(world.nameOf(id)).split(" ")[0]].some((name) => name && words.includes(name));
  };
  /** Whether `id` stands more than a landing above `other`. */
  const isAbove = (id: string, other: string): boolean => {
    const y = heightOf(id), otherY = heightOf(other);
    return y !== undefined && otherY !== undefined && y > otherY + FLOOR_DIFF_M;
  };
  /** Waits on the landing for someone coming down from a higher floor of the same building. */
  const meetOnStairs = (id: string, to: string, above: string, withIds: readonly string[]): CompanionGo => {
    holds.set(id, { to, from: placeId(id) ?? "", withIds, pending: new Map(), heldAtSec: clock, expiresAtSec: clock + RENDEZVOUS_WINDOW_SEC, stairs: { above, y: (heightOf(id) ?? 0) + LANDING_REACH_M } });
    return { held: true, withId: above, withIds: [above], rendezvous: true };
  };
  /** Connect people by reciprocal choices. A common destination is
   * insufficient, even if one traveller is holding the door for another. */
  const partyOf = (id: string, to: string, from: string | undefined): string[] => {
    const party = new Set([id]);
    for (const member of party) {
      const peers = choices.get(member)?.peers ?? [];
      for (const other of peers) {
        const held = holds.get(other);
        if (!held || held.stairs || held.to !== to || !held.withIds.includes(member) || !namedBy(other, member, to)
          || world.sleeping(other) || !sameBuilding(held.from, from)) continue;
        party.add(other);
      }
    }
    party.delete(id);
    return [...party];
  };
  /** The invitations a party still waits on. */
  const pendingOf = (party: readonly string[]): Map<string, number> =>
    new Map(party.flatMap((id) => [...holds.get(id)?.pending ?? []]).filter(([other]) => !party.includes(other)));
  /** Sends a party off at once; whoever lives on a lower floor steps out as the ones from the top reach their landing. */
  const launch = (party: readonly string[], to: string, extraWith: readonly string[] = []): void => {
    const top = party.reduce((best, id) => ((heightOf(id) ?? -Infinity) > (heightOf(best) ?? -Infinity) ? id : best));
    const below = party.filter((id) => isAbove(top, id)), out = party.filter((id) => !below.includes(id));
    const all = [...new Set([...party, ...extraWith])];
    for (const id of out) depart(id, to, true, all);
    for (const id of below) meetOnStairs(id, to, top, all);
    if (out.length > 1) world.log("companion-sync", { agents: out, to });
  };
  // A peer can already be leaving alone before their turn finishes.
  // Only carry an earlier invitation forward if they invited a member back.
  const movingPeers = (group: readonly string[], to: string) =>
    [...new Set(group.flatMap(member => holds.get(member)?.withIds ?? []))].filter(other =>
      !group.includes(other) && headingTo(other) === to && group.some(member => namedBy(other, member, to)));
  const launchHolder = (id: string, held: Hold): void => {
    const group = [id, ...partyOf(id, held.to, held.from)];
    launch(group, held.to, movingPeers(group, held.to));
  };

  return {
    /** Where an agent waiting at the door is about to go. */
    holdTarget: (id: string): string | undefined => holds.get(id)?.to,
    leavingFor,
    followTarget(id: string, guest: string) {
      const notice = notices.get(id);
      if (!notice?.heard.has(guest)) return;
      if ((holds.get(id)?.to ?? headingTo(id)) === notice.to) return notice.to;
    },
    refused: (id: string) => { leaving.delete(id); choices.delete(id); notices.delete(id); },

    /** An agent decides to go: with whoever holds the door for it, after companions on the way, after a short wait, or alone. */
    requestGo(agentId: string, destId: string, destName: string, companions: string | readonly string[] | undefined, nowSec: number): CompanionGo {
      clock = nowSec;
      if (headingTo(agentId) === destId) return { held: false };
      const named = [...new Set(typeof companions === "string" ? [companions] : companions ?? [])].filter((id) => id !== agentId);
      // Asking again for the same trip means it is done waiting.
      const prior = holds.get(agentId);
      const asked = prior?.to === destId;
      holds.delete(agentId);
      const myPlace = placeId(agentId), me = world.nameOf(agentId);
      if (!asked) notices.delete(agentId);
      if (!asked || named.length) choices.set(agentId, { to: destId, peers: named });
      const party = partyOf(agentId, destId, myPlace);
      const invited = asked ? [] : named.filter((id) => !party.includes(id) && canJoin(agentId, id));
      const tell = (guest: string, message: string) => {
        const previous = notices.get(agentId);
        const heard = previous?.to === destId ? previous.heard : new Set<string>();
        heard.add(guest);
        notices.set(agentId, { to: destId, heard });
        wake(guest, message);
      };
      const withYou = (guest: string): string => inWords(["you", ...[...party, ...invited].filter((id) => id !== guest).map(world.nameOf)]);
      const invite = (guest: string): void => {
        tell(guest, me + (isAbove(agentId, guest) ? " is heading downstairs to " : isAbove(guest, agentId) ? " is waiting downstairs to walk to " : " is heading out to ") + destName + " with " + withYou(guest));
      };
      const ahead = named.filter((id) => headingTo(id) === destId);
      if (party.length) {
        const pending = new Map([...pendingOf(party)].filter(([id]) => canJoin(agentId, id)));
        const fresh = invited.filter((id) => !pending.has(id));
        const movingWith = [...new Set([...ahead, ...movingPeers(party, destId)])];
        if (asked || (!pending.size && !fresh.length)) {
          launch([...party, agentId], destId, movingWith);
          const stairs = holds.get(agentId)?.stairs;
          const allWith = [...new Set([...party, ...movingWith])];
          return stairs ? { held: true, withId: stairs.above, withIds: [stairs.above], rendezvous: true } : { held: false, synced: true, withId: allWith[0]!, withIds: allWith };
        }
        if (fresh.length) seq += 1;
        for (const id of fresh) { pending.set(id, seq); invite(id); }
        // Everyone at the door waits for the same people until the same moment.
        const expiresAtSec = Math.max(...party.map((id) => holds.get(id)?.expiresAtSec ?? 0), fresh.length ? nowSec + HOLD_WINDOW_SEC : 0);
        const withIds = [...new Set([...party, ...pending.keys(), ...movingWith])];
        for (const id of party) { const held = holds.get(id); if (held) { held.expiresAtSec = expiresAtSec; held.withIds = [...new Set([...held.withIds, ...movingWith])]; } }
        holds.set(agentId, { to: destId, from: myPlace ?? "", withIds, pending, heldAtSec: nowSec, expiresAtSec });
        return { held: true, withId: [...pending.keys()][0]!, withIds: [...pending.keys()] };
      }
      if (ahead[0]) {
        for (const id of invited) invite(id);
        // A companion is walking down from a higher floor of our building: step out right as they reach our floor landing.
        const myY = heightOf(agentId), above = ahead.find((id) => myY !== undefined && (heightOf(id) ?? myY) > myY + LANDING_REACH_M && sameBuilding(myPlace, originOf(id)));
        if (above) return meetOnStairs(agentId, destId, above, ahead);
        depart(agentId, destId, true, ahead);
        return { held: false, withId: ahead[0], withIds: ahead };
      }
      const awaiting = asked || named.length ? [] : [...world.state.keys()].filter((other) => canJoin(agentId, other) && waitsFor(other, agentId));
      const guests = invited;
      if (!guests[0]) {
        // Waiting for someone entitles the waiter to notice their departure.
        // The departing person's choice of a solo trip still stands.
        for (const id of awaiting) tell(id, me + " is heading out to " + destName);
        depart(agentId, destId, false);
        return { held: false };
      }
      // Upstairs invites downstairs in the same building: start descending now and alert them to meet on the stairs.
      if (guests.every((id) => isAbove(agentId, id))) {
        for (const id of guests) tell(id, me + " is heading downstairs to " + destName + " to walk with " + withYou(id));
        depart(agentId, destId, false, guests);
        return { held: false, withId: guests[0], withIds: guests };
      }
      for (const id of guests) invite(id);
      const windowSec = guests.some((id) => placeId(id) !== myPlace) ? CROSS_FLOOR_WINDOW_SEC : HOLD_WINDOW_SEC;
      seq += 1;
      holds.set(agentId, { to: destId, from: myPlace ?? "", withIds: guests, pending: new Map(guests.map((id) => [id, seq])), heldAtSec: nowSec, expiresAtSec: nowSec + windowSec });
      return { held: true, withId: guests[0], withIds: guests };
    },

    /** Call as an agent reads its wake, so a turn already under way never counts as a no to a later invitation. */
    onTurnStart(agentId: string): void { turnSeq.set(agentId, seq); },

    /** An invited agent that finished its turn without coming lets those at the door leave without it. */
    onTurnDone(agentId: string, wentToPlaceId: string | undefined): void {
      const seen = turnSeq.get(agentId) ?? seq;
      const waiting = holds.get(agentId);
      const declined = [...holds].filter(([other, held]) => {
        const invitation = held.pending.get(agentId);
        if (invitation === undefined || invitation > seen) return false;
        const joined = (waiting?.to === held.to || wentToPlaceId === held.to) && namedBy(agentId, other, held.to);
        return !joined;
      });
      for (const [, held] of declined) {
        held.pending.delete(agentId);
        held.withIds = held.withIds.filter(id => id !== agentId);
      }
      for (const [id, held] of declined) {
        if (holds.get(id) === held && !pendingOf([id, ...partyOf(id, held.to, held.from)]).size) launchHolder(id, held);
      }
    },

    /** Ends every hold that has run its time, met on the stairs, or lost its point. */
    flush(nowSec: number): void {
      clock = nowSec;
      for (const [id, gone] of [...leaving]) {
        if (gone.from !== placeId(id) || nowSec - gone.atSec >= HOLD_WINDOW_SEC || nowSec < gone.atSec) leaving.delete(id);
      }
      // Asleep or already elsewhere: the trip is off, never a walk in its sleep.
      for (const [id, held] of [...holds]) if (world.sleeping(id) || placeId(id) !== held.from) holds.delete(id);
      for (const [id, trip] of choices) if ((holds.get(id)?.to ?? headingTo(id)) !== trip.to) choices.delete(id);
      for (const [id, notice] of notices) if ((holds.get(id)?.to ?? headingTo(id)) !== notice.to) notices.delete(id);
      for (const [id, held] of [...holds]) {
        if (holds.get(id) !== held) continue;
        const over = nowSec >= held.expiresAtSec || nowSec < held.heldAtSec;
        if (held.stairs) {
          const { above, y } = held.stairs, aboveY = heightOf(above), coming = aboveY !== undefined && headingTo(above) === held.to;
          const met = coming && aboveY <= y;
          if (met && namedBy(above, id, held.to) && namedBy(id, above, held.to)) world.log("companion-sync", { agents: [above, id], to: held.to, rendezvous: "stairs" });
          if (met || !coming || over) depart(id, held.to, true, held.withIds.filter((other) => headingTo(other) === held.to || holds.get(other)?.to === held.to));
          continue;
        }
        const waited = pendingOf([id, ...partyOf(id, held.to, held.from)]);
        if (over || ![...waited.keys()].some((other) => !world.sleeping(other) && sameBuilding(placeId(other), held.from))) launchHolder(id, held);
      }
    },
  };
}

export type CompanionSync = ReturnType<typeof createCompanionSync>;

/** What the one at the door is told, or nothing when it simply leaves. */
export const holdNote = (go: CompanionGo, destName: string, nameOf: (id: string) => string): string | undefined =>
  go.held && go.withId
    ? go.rendezvous
      ? "You wait by the door for " + nameOf(go.withId) + " to come downstairs before heading to " + destName + "."
      : "You wait a moment at the door for " + inWords((go.withIds ?? [go.withId]).map(nameOf)) + ", then head to " + destName + "."
    : undefined;
