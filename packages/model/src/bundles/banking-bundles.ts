// The bundles the Banking package provides (docs/banking.md). Data only: the one generic `use` carries them out
// through the account rules in bank.ts, and none runs or is offered unless Banking is installed.
import type { Bundle } from "./bundle-schema.ts";
import { bankingPackage } from "./banking.ts";

const banking = bankingPackage.id;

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
    id: "card-payments", name: "Card payments", on: ["place"], package: banking,
    description: "This place takes cards: pay a sum by debit or credit card at the reader, into the place's till. Staff hear of it.",
    params: { reader: { type: "text", label: "Reader", default: "card reader" } },
    things: {
      reader: {
        label: "{reader}",
        actions: {
          "pay {amount} by debit card": { moves: { from: "debit", to: "place", sum: "{amount}" } },
          "pay {amount} by credit card": { moves: { from: "credit", to: "place", sum: "{amount}" } },
        },
      },
    },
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
