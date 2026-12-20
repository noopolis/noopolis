// Spending: what the world layer settled as payments (`noopolis.payment.v1`, PAYMENTS.md), kept for one run and read by
// place and by simulated hour. Nothing is inferred from presence, needs or budgets. The ledger takes the reader's pages in
// order, forgets everything when the run changes or the page says to start over, shows only the latest session, and counts
// a payment id once however often it is read again.
import type { Payment } from "@noopolis/model";
import type { Reading } from "./instrument-readings.ts";

/** The reader's page (workbench/shared session-payments.ts), as this ledger needs it. */
export interface PaymentsPage { run: string; banking: boolean; payments: readonly Payment[]; next: number; /** The session the world is in now (explicit, so a rewind with no sale since still counts). */ session: number }

/** `no-run`: nothing is playing, so nothing was measured. `no-banking`: the run has no Banking, so no payment can happen. `measured`: sales are recorded, and none is a real zero. */
export type SpendAvailability = "no-run" | "no-banking" | "measured";

export interface HourTotal { /** Hours since the session's start, counting each pass of midnight. */ hour: number; amount: number; count: number }
export interface SpendView {
  availability: SpendAvailability;
  /** The session the figures cover: money keeps across a session reset, so only this session's sales are counted. */
  session: number | undefined;
  amount: number;
  count: number;
  hours: HourTotal[];
  /** The running total at each payment, for the chart. */
  series: Reading[];
}

export class SpendingLedger {
  private run: string | undefined;
  private banking: boolean | undefined;
  private current = 0;
  private cursor = 0;
  private byId = new Map<string, Payment>();

  /** Where the next read starts. */
  get from(): number {
    return this.cursor;
  }

  /** Forgets everything, as a fresh run does (a discarded run, a session started again, a project left). */
  clear(): void {
    this.run = undefined;
    this.banking = undefined;
    this.current = 0;
    this.cursor = 0;
    this.byId.clear();
  }

  /**
   * Takes a page read from `from`. A page of another run replaces everything and the next read starts at 0 (what a page
   * read from a stale cursor holds is not kept); null means no run, which is not zero sales.
   */
  apply(page: PaymentsPage | null, from: number): void {
    if (!page) return this.clear();
    if (page.run !== this.run) {
      this.clear();
      this.run = page.run;
      this.banking = page.banking;
      if (from !== 0) return;
    }
    this.banking = page.banking;
    this.current = page.session;
    for (const payment of page.payments) if (!this.byId.has(payment.id)) this.byId.set(payment.id, payment);
    this.cursor = Math.max(this.cursor, page.next);
  }

  /** The figures for the given places (all when none are given), from the world's current session only. */
  view(placeIds?: readonly string[]): SpendView {
    if (this.run === undefined) return { availability: "no-run", session: undefined, amount: 0, count: 0, hours: [], series: [] };
    if (this.banking === false) return { availability: "no-banking", session: undefined, amount: 0, count: 0, hours: [], series: [] };
    const all = [...this.byId.values()];
    const session = this.current;
    const mine = all.filter((p) => p.session === session && (!placeIds || placeIds.includes(p.place)));
    const hours = new Map<number, HourTotal>();
    const series: Reading[] = [];
    let amount = 0, day = 0, last = -1;
    for (const p of all.filter((x) => x.session === session)) {
      if (p.minute < last) day += 1;
      last = p.minute;
      if (placeIds && !placeIds.includes(p.place)) continue;
      const hour = day * 24 + Math.floor(p.minute / 60);
      const h = hours.get(hour) ?? { hour, amount: 0, count: 0 };
      h.amount += p.amount;
      h.count += 1;
      hours.set(hour, h);
      amount += p.amount;
      series.push({ tick: p.tick, time: p.time, value: amount });
    }
    return { availability: "measured", session, amount, count: mine.length, hours: [...hours.values()].sort((a, b) => a.hour - b.hour), series };
  }
}
