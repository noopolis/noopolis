// Wages (docs/banking.md): a place with payroll pays each of its staff a wage once a day at its payday hour, from its
// till. The world clock drives it, never a body, so fixed, seeded and model runs are paid alike. Each wage is a `bank`
// entry in the world record, so `replayAccounts` rebuilds it; a till that cannot pay pays nothing, and the record and
// the staff member's next wake say so. Each wage, paid or not, also reaches the run's Feed as a plain line.
import { moveMoney, openAccount, tillOf } from "@noopolis/model";
import type { World, WorldPlace } from "./society-world.ts";

/** A Feed line about one staff member's wage: "is paid a wage of 60 by Bakery (its till now holds 440)". */
export type WageLine = (staff: string, text: string) => void;

/** Pays one place's wages now, staff in order; those it cannot pay are told. */
export function payWages(world: World, place: WorldPlace, line: WageLine = () => undefined): void {
  const wages = place.setup.wages;
  if (!wages) return;
  const till = tillOf(place.id);
  for (const staff of place.setup.staff) {
    const account = world.accounts.get(staff);
    if (!account) continue;
    const done = moveMoney({ from: "account", to: "person", sum: wages.sum }, { items: [], account: world.accounts.get(till) ?? openAccount() }, account);
    if (!done.ok || !done.account || !done.other) {
      world.log("unpaid", { agent: till, party: staff, sum: wages.sum, place: place.id, why: "the till is short" });
      world.notify(staff, place.name + " could not pay your wage of " + wages.sum + ": its till is short");
      line(staff, "is not paid a wage of " + wages.sum + " by " + place.name + ": its till is short");
      continue;
    }
    world.accounts.set(till, done.account);
    world.accounts.set(staff, done.other);
    world.log("bank", { agent: till, from: "account", to: "person", sum: wages.sum, party: staff, place: place.id, action: "wage" });
    world.notify(staff, place.name + " paid your wage of " + wages.sum);
    line(staff, "is paid a wage of " + wages.sum + " by " + place.name + " (its till now holds " + done.account.balance + ")");
  }
}

/** Follows the world clock (minutes of the day): each call pays every place whose payday hour passed since the last
 * call, across midnight too. The first call only sets the clock, so a run never pays for a day it did not see, and so
 * does a call whose tick went back: a jump into the past crosses no payday. */
export function payroll(world: World, line?: WageLine): (minute: number, tick?: number) => void {
  let last: number | undefined, lastTick: number | undefined;
  return (now, tick) => {
    const before = last, rewound = tick !== undefined && lastTick !== undefined && tick < lastTick;
    last = now;
    lastTick = tick ?? lastTick;
    if (before === undefined || before === now || rewound) return;
    for (const place of world.places.values()) {
      const at = place.setup.wages && place.setup.wages.hour * 60;
      if (at === undefined) continue;
      if (before < now ? before < at && at <= now : at > before || at <= now) payWages(world, place, line);
    }
  };
}
