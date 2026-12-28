// Two agents who want to walk together step out on the same tick. A departure waits at the door for a few seconds while
// the other decides, and every hold ends by itself: joined, declined or timed out. Nobody is ever walked by someone else.
import type { WorldView } from "./society-bodies.ts";
import type { World } from "./society-world.ts";

export const HOLD_WINDOW_SEC = 15;
const COURTESY_WINDOW_SEC = 10;
const CROSS_FLOOR_WINDOW_SEC = 20;
const RENDEZVOUS_WINDOW_SEC = 55;
const FLOOR_DIFF_M = 0.8;
const LANDING_REACH_M = 1.1;

interface Hold {
  to: string; name: string; from: string; withId: string;
  heldAtSec: number; expiresAtSec: number; seq: number;
  /** When set, hold at this floor until the upstairs companion descends to `y <= waitY`. */
  waitY?: number | undefined;
}

export interface CompanionGo { held: boolean; synced?: boolean; withId?: string; rendezvous?: boolean }

export interface CompanionDeps {
  world: Pick<World, "placeOf" | "places" | "sleeping" | "of" | "state" | "nameOf" | "handles" | "log" | "bodyOf" | "fixed" | "walkingTo">;
  view?: Pick<WorldView, "where"> | undefined;
  wake: (agent: string, why: string) => void;
  /** Sends an agent on its way. `atOnce` leaves this tick, else its own turn may finish first. */
  dispatchGo: (agent: string, to: string, atOnce: boolean) => void;
}

const plain = (text: string): string => text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The world's clock in seconds that only ever count up: the live clock when known, else tick duration or day/minute. */
export const clockSec = (view: Pick<WorldView, "simTimeSec" | "simSecondsPerTick" | "tick" | "day" | "minute">): number =>
  view.simTimeSec ?? (view.simSecondsPerTick && view.tick !== undefined ? view.tick * view.simSecondsPerTick : ((view.day ?? 0) * 1440 + view.minute) * 60);

/** Reads "Día supermarket with @tomas" or "with @tomas". Only a real agent's name counts, so a place called "Room with a view" stays whole. */
export function parseCompanionGo(rawTo: string, who: (name: string) => string | undefined): { placeQuery: string; companionId?: string } {
  const raw = rawTo.trim();
  const agentOf = (text: string): string | undefined => {
    const name = text.trim().replace(/[.,!?]+$/, "");
    return who(name) ?? (name.startsWith("@") ? who(name.split(/[\s,]/)[0] ?? "") : undefined);
  };
  const alone = /^(?:(?:go |walk )?(?:together )?with|alongside|follow(?:ing)?)\s+(.+)$/i.exec(raw)?.[1] ?? (raw.startsWith("@") ? raw : undefined);
  const follow = alone && agentOf(alone);
  if (follow) return { placeQuery: "", companionId: follow };
  const [, place, name] = /^(.*\S)\s+(?:with|alongside)\s+(.+)$/i.exec(raw) ?? [];
  const companionId = name && agentOf(name);
  return place && companionId ? { placeQuery: place.replace(/\s+together$/i, ""), companionId } : { placeQuery: raw };
}

export function createCompanionSync({ world, view, wake, dispatchGo }: CompanionDeps) {
  const holds = new Map<string, Hold>();
  /** Who was just sent off, until the world shows them walking. */
  const leaving = new Map<string, { to: string; from: string | undefined; atSec: number }>();
  /** The last hold made before each agent's current turn began: a turn answers only the invitations it could see. */
  const turnSeq = new Map<string, number>();
  let seq = 0, clock = 0;

  const placeId = (id: string): string | undefined => world.placeOf(id)?.id;
  const buildingOf = (place: string | undefined): string | undefined => (place ? world.places.get(place)?.building : undefined);
  const sameBuilding = (a: string | undefined, b: string | undefined): boolean =>
    Boolean(a && b && (a === b || (buildingOf(a) !== undefined && buildingOf(a) === buildingOf(b))));
  const heightOf = (id: string): number | undefined => view?.where(id).y;
  const originOf = (id: string): string | undefined => view?.where(id).from ?? leaving.get(id)?.from ?? placeId(id);
  const depart = (id: string, to: string, atOnce: boolean): void => {
    holds.delete(id);
    leaving.set(id, { to, from: placeId(id), atSec: clock });
    dispatchGo(id, to, atOnce);
  };
  const leavingFor = (id: string): string | undefined => {
    const gone = leaving.get(id);
    return gone && gone.from === placeId(id) && clock >= gone.atSec && clock - gone.atSec < HOLD_WINDOW_SEC ? gone.to : undefined;
  };
  const headingTo = (id: string): string | undefined => world.walkingTo(id) ?? leavingFor(id);
  /** Someone in the same place or apartment block who can still make up their own mind to come along. */
  const canJoin = (id: string, other: string): boolean =>
    other !== id && sameBuilding(placeId(id), placeId(other)) && !world.sleeping(other)
    && world.bodyOf(other) === "llm" && !world.fixed(other) && !headingTo(other);
  const waitsFor = (other: string, id: string): boolean => {
    const words = plain(world.of(other).waitingFor ?? "").split(/[^a-z0-9]+/);
    return [world.handles.get(id), plain(world.nameOf(id)).split(" ")[0]].some((name) => name && words.includes(name));
  };
  const hold = (id: string, to: string, name: string, withId: string, nowSec: number, windowSec: number, waitY?: number): CompanionGo => {
    holds.set(id, { to, name, from: placeId(id) ?? "", withId, heldAtSec: nowSec, expiresAtSec: nowSec + windowSec, seq: seq += 1, ...(waitY !== undefined && { waitY }) });
    return { held: true, withId, ...(waitY !== undefined && { rendezvous: true }) };
  };

  return {
    /** Where an agent waiting at the door is about to go. */
    holdTarget: (id: string): string | undefined => holds.get(id)?.to,
    leavingFor,

    /** An agent decides to go: with whoever holds the door for it, after a companion on the way, after a short wait, or alone. */
    requestGo(agentId: string, destId: string, destName: string, companionId: string | undefined, nowSec: number): CompanionGo {
      clock = nowSec;
      if (headingTo(agentId) === destId) return { held: false };
      const asked = holds.get(agentId)?.to === destId;
      holds.delete(agentId);
      const myPlace = placeId(agentId), myY = heightOf(agentId);
      const joined = [...holds].filter(([other, held]) => held.waitY === undefined && held.to === destId && sameBuilding(held.from, myPlace) && (held.withId === agentId || other === companionId));
      if (joined[0]) {
        const [firstOther] = joined[0];
        const otherY = heightOf(firstOther);
        // If joining from upstairs in the same building, start walking down now while downstairs waits for our landing height.
        if (myY !== undefined && otherY !== undefined && myY > otherY + FLOOR_DIFF_M) {
          depart(agentId, destId, true);
          hold(firstOther, destId, destName, agentId, nowSec, RENDEZVOUS_WINDOW_SEC, otherY + LANDING_REACH_M);
          return { held: false, synced: true, withId: firstOther };
        }
        const together = [...joined.map(([other]) => other), agentId];
        for (const id of together) depart(id, destId, true);
        world.log("companion-sync", { agents: together, to: destId });
        return { held: false, synced: true, withId: firstOther };
      }
      if (companionId && headingTo(companionId) === destId) {
        const compY = heightOf(companionId);
        // Companion is walking down from a higher floor of our building: step out right as they reach our floor landing.
        if (myY !== undefined && compY !== undefined && compY > myY + LANDING_REACH_M && sameBuilding(myPlace, originOf(companionId))) {
          return hold(agentId, destId, destName, companionId, nowSec, RENDEZVOUS_WINDOW_SEC, myY + LANDING_REACH_M);
        }
        depart(agentId, destId, true);
        return { held: false, withId: companionId };
      }
      // Asking again for the same trip means it is done waiting.
      if (!asked && companionId && canJoin(agentId, companionId)) {
        const compY = heightOf(companionId);
        // Upstairs invites downstairs in the same building: start descending now and alert downstairs to meet on the stairs.
        if (myY !== undefined && compY !== undefined && myY > compY + FLOOR_DIFF_M) {
          wake(companionId, world.nameOf(agentId) + " is heading downstairs to " + destName + " to walk with you");
          depart(agentId, destId, false);
          return { held: false, withId: companionId };
        }
        const crossFloor = placeId(companionId) !== myPlace;
        wake(companionId, world.nameOf(agentId) + (crossFloor ? " is waiting downstairs to walk to " + destName + " with you" : " is heading out to " + destName + " with you"));
        return hold(agentId, destId, destName, companionId, nowSec, crossFloor ? CROSS_FLOOR_WINDOW_SEC : HOLD_WINDOW_SEC);
      }
      const waiting = asked || companionId ? undefined : [...world.state.keys()].find((other) => canJoin(agentId, other) && waitsFor(other, agentId));
      if (waiting) {
        const waitY = heightOf(waiting);
        if (myY !== undefined && waitY !== undefined && myY > waitY + FLOOR_DIFF_M) {
          wake(waiting, world.nameOf(agentId) + " is heading downstairs to " + destName);
          depart(agentId, destId, false);
          return { held: false, withId: waiting };
        }
        wake(waiting, world.nameOf(agentId) + " is heading out to " + destName);
        return hold(agentId, destId, destName, waiting, nowSec, COURTESY_WINDOW_SEC);
      }
      depart(agentId, destId, false);
      return { held: false };
    },

    /** Call as an agent reads its wake, so a turn already under way never counts as a no to a later invitation. */
    onTurnStart(agentId: string): void { turnSeq.set(agentId, seq); },

    /** An invited agent that finished its turn without coming lets the one at the door leave alone. */
    onTurnDone(agentId: string, wentToPlaceId: string | undefined): void {
      const seen = turnSeq.get(agentId) ?? seq;
      for (const [other, held] of [...holds]) {
        if (held.waitY === undefined && held.withId === agentId && held.seq <= seen && wentToPlaceId !== held.to) depart(other, held.to, true);
      }
    },

    /** Ends every hold that has run its time, met on the stairs, or lost its point. */
    flush(nowSec: number): void {
      clock = nowSec;
      for (const [id, gone] of [...leaving]) {
        if (gone.from !== placeId(id) || nowSec - gone.atSec >= HOLD_WINDOW_SEC || nowSec < gone.atSec) leaving.delete(id);
      }
      for (const [id, held] of [...holds]) {
        // Asleep or already elsewhere: the trip is off, never a walk in its sleep.
        if (world.sleeping(id) || placeId(id) !== held.from) { holds.delete(id); continue; }
        if (held.waitY !== undefined) {
          const yOther = heightOf(held.withId);
          const met = yOther !== undefined && yOther <= held.waitY && headingTo(held.withId) === held.to;
          if (met || yOther === undefined || headingTo(held.withId) !== held.to || nowSec >= held.expiresAtSec || nowSec < held.heldAtSec) {
            if (met) world.log("companion-sync", { agents: [held.withId, id], to: held.to, rendezvous: "stairs" });
            depart(id, held.to, true);
          }
          continue;
        }
        if (nowSec >= held.expiresAtSec || nowSec < held.heldAtSec || world.sleeping(held.withId) || !sameBuilding(placeId(held.withId), held.from)) depart(id, held.to, true);
      }
    },
  };
}

export type CompanionSync = ReturnType<typeof createCompanionSync>;

/** Where following someone leads: where they wait to go, where they were just sent, or where they walk now. */
export const resolveFollowTarget = (companionId: string, world: Pick<World, "walkingTo">, sync: Pick<CompanionSync, "holdTarget" | "leavingFor">): string | undefined =>
  sync.holdTarget(companionId) ?? world.walkingTo(companionId) ?? sync.leavingFor(companionId);

/** What the one at the door is told, or nothing when it simply leaves. */
export const holdNote = (go: CompanionGo, destName: string, nameOf: (id: string) => string): string | undefined =>
  go.held && go.withId
    ? go.rendezvous
      ? "You listen at the door as " + nameOf(go.withId) + " comes down the stairs to walk to " + destName + " together."
      : "You wait a moment at the door for " + nameOf(go.withId) + ", then head to " + destName + "."
    : undefined;
