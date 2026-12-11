// A shop's or bar's money at a glance (docs/banking.md): how customers pay at its counter, what its till opens with and the
// wage it pays its staff each day. Read and set from the place's own sidebar, over the same bundles the Bundles panel
// lists (`counter-service`, `machine`, `payroll`), so there is one source of truth and nothing new to save.
import type { AttachedBundle, ParamValue } from "./bundle-schema.ts";
import { bankingInstalled } from "./banking.ts";
import { teamSetup } from "./place-preview.ts";
import { bundleParams, defaultBundles } from "./place-setup.ts";
import { bundleById } from "./starter-bundles.ts";
import type { Society, Team } from "../project/schema.ts";

/** The bundles that sell over a counter: each takes debit and credit cards while Banking is installed. */
export const CARD_COUNTERS = ["counter-service", "machine"] as const;
const PAYROLL = "payroll";

export interface PlacePayroll { till: number; wage: number; payday: number }

/** How customers pay at a counter: by card, in cash, or either. */
export const PAYMENT_METHODS = ["card", "cash", "both"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
const isPayment = (value: unknown): value is PaymentMethod => (PAYMENT_METHODS as readonly unknown[]).includes(value);

export interface PlaceMoney {
  /** Whether the Banking package is installed, without which nothing here runs. */
  banking: boolean;
  /** How customers pay at its counter; undefined when it sells nothing over one. A vending machine takes both. */
  payment?: PaymentMethod;
  /** Its payroll's settings, when it pays wages. */
  payroll?: PlacePayroll;
  /** Who it pays: its counter's staff, else the people who work here. */
  staff: string[];
}

const bundlesOf = (team: Team): AttachedBundle[] => (team.bundles?.length ? team.bundles : defaultBundles(false));

const numberParam = (params: Record<string, ParamValue>, name: string): number => {
  const value = params[name];
  return typeof value === "number" ? value : 0;
};

/** What a place takes and pays, as its sidebar shows it. */
export function placeMoney(s: Society, team: Team): PlaceMoney {
  const bundles = bundlesOf(team);
  const payroll = bundles.find((entry) => entry.bundle === PAYROLL);
  const bundle = bundleById(PAYROLL);
  const params = payroll && bundle ? bundleParams(bundle, payroll) : undefined;
  const counter = bundles.find((entry) => (CARD_COUNTERS as readonly string[]).includes(entry.bundle));
  const service = bundleById("counter-service");
  const chosen = counter?.bundle === "counter-service" && service ? bundleParams(service, counter)["payment"] : "both";
  return {
    banking: bankingInstalled(s),
    ...(counter && { payment: isPayment(chosen) ? chosen : "card" }),
    ...(params && { payroll: { till: numberParam(params, "till"), wage: numberParam(params, "wage"), payday: numberParam(params, "payday") } }),
    staff: payroll ? teamSetup(s, team).staff : [],
  };
}

/** Sets a place to sell over a counter (a menu and staff) or not, keeping every other bundle. */
function setCounter(team: Team, on: boolean): void {
  const bundles = bundlesOf(team).filter((entry) => !(CARD_COUNTERS as readonly string[]).includes(entry.bundle) || on);
  if (on && !bundles.some((entry) => (CARD_COUNTERS as readonly string[]).includes(entry.bundle))) {
    if (!bundles.some((entry) => entry.bundle === "room-with-rules")) bundles.unshift({ bundle: "room-with-rules" });
    bundles.push({ bundle: "counter-service" });
  }
  team.bundles = bundles;
}

/** Sets how customers pay at the place's counter, adding a counter when it has none; null removes the counter. */
export function setPayment(team: Team, method: PaymentMethod | null): void {
  setCounter(team, method !== null);
  if (method === null) return;
  team.bundles = (team.bundles ?? []).map((entry) => (entry.bundle === "counter-service" ? { ...entry, params: { ...entry.params, payment: method } } : entry));
}

/** Turns wages on (with the package's defaults), changes them, or turns them off; the rest of its bundles stay. */
export function setPayroll(team: Team, next: Partial<PlacePayroll> | null): void {
  const bundles = bundlesOf(team);
  const at = bundles.findIndex((entry) => entry.bundle === PAYROLL);
  if (next === null) { team.bundles = bundles.filter((_, i) => i !== at); return; }
  const bundle = bundleById(PAYROLL);
  const current = bundle ? bundleParams(bundle, bundles[at]) : {};
  const whole = (value: number | undefined, fallback: ParamValue | undefined): number => Math.max(0, Math.round(value ?? (typeof fallback === "number" ? fallback : 0)));
  const params = { till: whole(next.till, current["till"]), wage: Math.max(1, whole(next.wage, current["wage"])), payday: Math.min(23, whole(next.payday, current["payday"])) };
  const entry: AttachedBundle = { bundle: PAYROLL, params };
  team.bundles = at < 0 ? [...bundles, entry] : bundles.map((item, i) => (i === at ? entry : item));
}
