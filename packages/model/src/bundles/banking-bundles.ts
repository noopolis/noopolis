// The bundles the Banking package provides (docs/banking.md). Data only: the one generic `use` carries them out
// through the account rules in bank.ts, and none runs or is offered unless Banking is installed. `byCard` is the
// package's share of a counter: the card actions a seller gains while Banking is installed.
import type { Bundle } from "./bundle-schema.ts";
import { bankingPackage } from "./banking.ts";

const banking = bankingPackage.id;

type Action = NonNullable<Bundle["things"]>[string]["actions"][string];

/** `name` paid by debit or by credit card into this place's till, the `sum` it costs, with what it `gives` in the same
 * action; neither runs unless Banking is installed, nor unless the place's choices are those `when` lists. */
export const byCard = (name: string, sum: string, gives?: Action["gives"], when?: Action["when"]): Record<string, Action> => Object.fromEntries((["debit", "credit"] as const).map((from) =>
  [name + " by " + from + " card", { package: banking, moves: { from, to: "place", sum }, ...(gives && { gives }), ...(when && { when }) }]));

/** `name` paid in cash into this place's till, the `sum` it costs; runs only while Banking is installed (a till is the
 * owner's account), and only while the place's choices are those `when` lists. */
export const inCash = (name: string, sum: string, when?: Action["when"]): Record<string, Action> =>
  ({ [name + " in cash"]: { package: banking, moves: { from: "cash", to: "place", sum }, ...(when && { when }) } });

export const bankingBundles: Bundle[] = [
  {
    id: "cash-machine", name: "Cash machine", on: ["place"], package: banking,
    description: "An ATM: show a debit card to take cash out of your account, pay cash in or check the balance.",
    params: {
      machine: { type: "text", label: "Machine", default: "cash machine" },
      limit: { type: "number", label: "Most cash at a time", default: 200, min: 10, max: 2000, step: 10 },
    },
    things: {
      machine: {
        label: "{machine}",
        actions: {
          "withdraw {amount}": { shows: "debit card", moves: { from: "account", to: "cash", sum: "{amount}", max: "{limit}" } },
          "deposit {amount}": { shows: "debit card", moves: { from: "cash", to: "account", sum: "{amount}" } },
          "check balance": { shows: "debit card", tells: "balance" },
        },
      },
    },
  },
  {
    id: "payroll", name: "Payroll", on: ["place"], package: banking,
    description: "This place pays its staff: its till opens with the owner's money, and each day at the payday hour it pays every staff member a wage. Staff are the counter's, else the people who work here.",
    params: {
      till: { type: "number", label: "Till opens with", default: 500, min: 0, max: 100000, step: 50 },
      wage: { type: "number", label: "Wage a day", default: 60, min: 1, max: 10000, step: 5 },
      payday: { type: "number", label: "Payday hour (0 to 23)", default: 18, min: 0, max: 23, step: 1 },
    },
    till: "{till}", wages: { sum: "{wage}", at: "{payday}" },
  },
  {
    id: "phone-banking", name: "Phone banking", on: ["item"], package: banking,
    auto: "Every phone carries it while Banking is installed.",
    description: "Banking on a phone: check the balance, send money to a person's account, pay off the credit card.",
    things: {
      app: {
        label: "bank app",
        actions: {
          "check balance": { tells: "balance" },
          "transfer {amount} to {person}": { moves: { from: "account", to: "person", sum: "{amount}" } },
          "pay off card {amount}": { moves: { from: "account", to: "credit", sum: "{amount}" } },
        },
      },
    },
  },
];

/** The bundles a package adds by itself to held items, by item label: every phone banks while Banking is installed. */
export const packageItemBundles: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  [banking]: { phone: ["phone-banking"] },
};
