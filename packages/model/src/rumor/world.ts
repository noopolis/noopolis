// The rumor "the supermarket is running out of toilet paper" moving through the building: a dose-threshold contagion
// (Dodds and Watts 2004; Centola and Macy 2007). Someone repeats it only after hearing it from `k` distinct people
// within the window; a repeater tells each person met with `tellChance` for `repeatHours`, and posts or forwards it in
// the chat once with `postChance`. Every tick is synchronous: who repeats is fixed at the start of the tick, so the
// order people are visited in never matters. All randomness is keyed SHA-256 draws on the seed. Modeled behavior, not
// validated human behavior.
import { drawUnitForStream } from "../population/sha256.ts";
import { raggioBuilding, type RumorBuilding } from "./building.ts";
import { RUMOR_TICK_MINUTES, type RumorChannel, type RumorConfig, type RumorPlace } from "./config.ts";
import { checkedDecisions, type RumorDecision, type RumorObservation } from "./decisions.ts";
import { rumorEncounters } from "./encounters.ts";
import { rumorSchedule, placeOf, type RumorSchedule } from "./schedule.ts";

// rumor.stop falls on the first tick someone no longer repeats it.
export type RumorEventKind = "rumor.plant" | "rumor.exposure" | "rumor.adopt" | "rumor.stop" | "rumor.chat-post"
  | "rumor.move" | "rumor.shop" | "rumor.shelves-empty";

export interface RumorEvent {
  readonly kind: RumorEventKind;
  /** Who tells, posts, moves or shops; "world" for the shelf. */
  readonly source: string;
  readonly target: string;
  readonly payload: Readonly<Record<string, string | number | boolean>>;
}

interface Mind { adopted: number; sources: Map<number, number>; acted: boolean; lastCheck: number }
interface Hearing { to: number; from: number; channel: RumorChannel }

const NEVER = -1_000_000;

/** One run of the experiment: build it, then call `step` once per tick from 0. */
export class RumorWorld {
  readonly building: RumorBuilding = raggioBuilding();
  readonly schedule: RumorSchedule;
  private minds: Mind[] = [];
  private posts: { from: number; tick: number }[] = [];
  private inbox: { to: number; from: number; tick: number }[] = [];
  private stock: number;
  private tick = 0;
  private readonly windowTicks: number;
  private readonly repeatTicks: number;
  readonly config: RumorConfig;
  readonly seed: string;

  constructor(config: RumorConfig, seed: string) {
    this.config = config;
    this.seed = seed;
    this.schedule = rumorSchedule(this.building, seed, config.days);
    this.windowTicks = Math.round((config.windowHours * 60) / RUMOR_TICK_MINUTES);
    this.repeatTicks = Math.round((config.repeatHours * 60) / RUMOR_TICK_MINUTES);
    this.stock = config.stock;
    this.minds = this.building.residents.map(() => ({ adopted: NEVER, sources: new Map(), acted: false, lastCheck: -1 }));
    for (const id of config.plant) {
      const mind = this.minds[this.index(id)];
      if (mind) mind.adopted = -1;
    }
  }

  get ticks(): number { return this.schedule.ticks; }
  get now(): number { return this.tick; }

  private index(id: string): number {
    const at = this.building.residents.findIndex((r) => r.id === id);
    if (at < 0) throw new Error(`No resident ${id} in the building.`);
    return at;
  }
  private id = (who: number): string => this.building.residents[who]?.id ?? String(who);
  private draw = (key: string): number => drawUnitForStream(`${this.seed}|${key}`);
  private repeating(who: number, tick: number): boolean {
    const a = this.minds[who]?.adopted ?? NEVER;
    return a < tick && tick <= a + this.repeatTicks;
  }

  // The recorder can inspect the next set of simultaneous deliveries without advancing the world.
  preview(): RumorObservation[] {
    if (this.tick >= this.ticks) return [];
    const before = this.snapshot();
    try { return this.observations(this.collect([])); }
    finally { this.restore(before); }
  }

  private observations(heard: Hearing[]): RumorObservation[] {
    const byListener = new Map<number, Hearing[]>();
    for (const h of heard) {
      const group = byListener.get(h.to) ?? [];
      group.push(h);
      byListener.set(h.to, group);
    }
    const out: RumorObservation[] = this.tick === 0 ? this.config.plant.map((who) => ({
      tick: 0, who, phase: "plant", heard: [], previous: [], distinct: 0,
    })) : [];
    for (const [to, group] of byListener) {
      const mind = this.minds[to];
      if (!mind) throw new Error("Unknown listener.");
      const previous = [...mind.sources].filter(([, at]) => this.tick - at < this.windowTicks)
        .map(([from, tick]) => ({ from: this.id(from), tick }));
      const incoming = group.map(({ from, channel }) => ({ from: this.id(from), channel }));
      const phase = mind.adopted === NEVER ? "eligible" : this.repeating(to, this.tick) ? "repeating" : "stopped";
      out.push({ tick: this.tick, who: this.id(to), phase, heard: incoming, previous,
        distinct: new Set([...previous, ...incoming].map((h) => h.from)).size });
    }
    return out;
  }

  private collect(events: RumorEvent[]): Hearing[] {
    const t = this.tick, heard: Hearing[] = [];
    this.moves(t, events);
    for (const { a, b, channel } of rumorEncounters(this.building, this.schedule, t, this.seed)) {
      for (const [from, to] of [[a, b], [b, a]] as const) {
        if (this.repeating(from, t) && this.draw(`tell|${from}|${to}|${t}`) < this.config.tellChance) heard.push({ from, to, channel });
      }
    }
    if (this.config.chat !== "off") this.chat(t, heard, events);
    this.shop(t, events);
    return heard;
  }

  /** Advances one tick synchronously. All inputs are data, never callbacks. */
  step(inputs: readonly RumorDecision[] = []): RumorEvent[] {
    const t = this.tick, events: RumorEvent[] = [];
    if (t >= this.ticks) return events;
    const heard = this.collect(events);
    const decisions = checkedDecisions(this.config.k === "recorded" ? this.observations(heard) : [], inputs);
    if (t === 0) events.unshift(...this.config.plant.map((id): RumorEvent => ({
      kind: "rumor.plant", source: id, target: id, payload: this.response(decisions.get(id)),
    })));
    // Keep every exposure in ledger order. A joint answer follows the last delivery to this listener.
    const last = new Map(heard.map((h) => [h.to, h]));
    for (const h of heard) this.hear(h, t, events, last.get(h.to) === h ? decisions.get(this.id(h.to)) : undefined);
    this.minds.forEach((mind, who) => {
      if (mind.adopted > NEVER && t === mind.adopted + this.repeatTicks + 1) events.push({ kind: "rumor.stop", source: this.id(who), target: this.id(who), payload: {} });
    });
    this.tick = t + 1;
    return events;
  }

  private moves(t: number, events: RumorEvent[]): void {
    for (let who = 0; who < this.schedule.people; who++) {
      const now = placeOf(this.schedule, t, who), before: RumorPlace = t > 0 ? placeOf(this.schedule, t - 1, who) : "home";
      if (now !== before) events.push({ kind: "rumor.move", source: this.id(who), target: now, payload: { from: before } });
    }
  }

  private chat(t: number, heard: Hearing[], events: RumorEvent[]): void {
    const { residents } = this.building;
    this.schedule.checks.forEach((ticks, who) => {
      const mind = this.minds[who];
      if (!mind || !ticks.includes(t)) return;
      // Read first, only what was sent before this tick.
      if (this.config.chat === "group") {
        for (const post of this.posts) if (post.tick < t && post.tick > mind.lastCheck && post.from !== who) heard.push({ from: post.from, to: who, channel: "chat" });
      } else {
        for (const item of this.inbox) if (item.to === who && item.tick < t && item.tick > mind.lastCheck) heard.push({ from: item.from, to: who, channel: "chat" });
      }
      mind.lastCheck = t;
      if (mind.acted || !this.repeating(who, t)) return;
      mind.acted = true;
      if (this.draw(`post|${who}`) >= this.config.postChance) return;
      if (this.config.chat === "group") {
        this.posts.push({ from: who, tick: t });
        events.push({ kind: "rumor.chat-post", source: this.id(who), target: "group", payload: { mode: "group" } });
        return;
      }
      // Forwards go to one or two chat members on another stair: the long ties of the theory.
      const core = residents[who]?.core;
      const others = residents.map((r, i) => ({ r, i })).filter(({ r, i }) => r.chat && i !== who && r.core !== core)
        .sort((x, y) => this.draw(`fwd-order|${who}|${x.i}`) - this.draw(`fwd-order|${who}|${y.i}`));
      const count = this.draw(`fwd-count|${who}`) < 0.5 ? 1 : 2;
      for (const { i } of others.slice(0, count)) {
        this.inbox.push({ to: i, from: who, tick: t });
        events.push({ kind: "rumor.chat-post", source: this.id(who), target: this.id(i), payload: { mode: "forwards" } });
      }
    });
  }

  // A resident who reaches the front of the Dia queue buys: a repeater 4 packs, anyone else 1 pack 3 times in 10.
  private shop(t: number, events: RumorEvent[]): void {
    for (let who = 0; who < this.schedule.people; who++) {
      const atFront = placeOf(this.schedule, t, who) === "line" && (t + 1 >= this.ticks || placeOf(this.schedule, t + 1, who) !== "line");
      if (!atFront) continue;
      const want = this.repeating(who, t) ? 4 : this.draw(`buy|${who}|${t}`) < 0.3 ? 1 : 0;
      if (want === 0 || this.stock === 0) continue;
      const packs = Math.min(want, this.stock);
      this.stock -= packs;
      events.push({ kind: "rumor.shop", source: this.id(who), target: "dia", payload: { packs, stock: this.stock, repeater: want === 4 } });
      if (this.stock === 0) events.push({ kind: "rumor.shelves-empty", source: "world", target: "dia", payload: {} });
    }
  }

  private response(d?: RumorDecision): RumorEvent["payload"] {
    return d ? { believe: d.believe, repeat: d.repeat, line: d.line, promptHash: d.promptHash } : {};
  }

  private hear({ from, to, channel }: Hearing, t: number, events: RumorEvent[], decision?: RumorDecision): void {
    const mind = this.minds[to];
    if (!mind) return;
    const adoptedAlready = mind.adopted > NEVER;
    mind.sources.set(from, t);
    let distinct = 0;
    for (const at of mind.sources.values()) if (t - at < this.windowTicks) distinct++;
    const repeat = this.config.k === "recorded" ? decision?.repeat === true : distinct >= this.config.k;
    const adopts = !adoptedAlready && repeat;
    events.push({ kind: "rumor.exposure", source: this.id(from), target: this.id(to),
      payload: { channel, distinct, k: this.config.k, adopts, ...this.response(decision) } });
    if (!adopts) return;
    mind.adopted = t;
    events.push({ kind: "rumor.adopt", source: this.id(to), target: this.id(to), payload: { channel, distinct, ...(decision && { line: decision.line }) } });
  }

  /** The run state, enough with the config and seed to continue exactly. */
  snapshot(): RumorSnapshot {
    return {
      tick: this.tick, stock: this.stock,
      minds: this.minds.map((m) => [m.adopted, m.acted ? 1 : 0, m.lastCheck, [...m.sources].map(([w, at]) => `${w}@${at}`).join(";")]),
      posts: this.posts.map((p) => `${p.from}@${p.tick}`).join(";"),
      inbox: this.inbox.map((i) => `${i.to}<${i.from}@${i.tick}`).join(";"),
    };
  }

  restore(s: RumorSnapshot): void {
    this.tick = s.tick;
    this.stock = s.stock;
    const pairs = (text: string): number[][] => text ? text.split(";").map((p) => p.split(/[<@]/u).map(Number)) : [];
    this.minds = s.minds.map(([adopted, acted, lastCheck, sources]) => ({
      adopted, acted: acted === 1, lastCheck, sources: new Map(pairs(sources).map(([w = 0, at = 0]) => [w, at])),
    }));
    this.posts = pairs(s.posts).map(([from = 0, tick = 0]) => ({ from, tick }));
    this.inbox = pairs(s.inbox).map(([to = 0, from = 0, tick = 0]) => ({ to, from, tick }));
  }
}

export interface RumorSnapshot {
  tick: number;
  stock: number;
  /** Per resident: adopted tick, acted in chat (0 or 1), last chat check, "who@tick;..." sources. */
  minds: [number, number, number, string][];
  posts: string;
  inbox: string;
}
