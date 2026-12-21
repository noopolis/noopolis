// The Banking simulation package (docs/banking.md): installed, every agent has an account; debit and credit cards are
// items it may start with; cash machines, payroll and phone banking are bundles, and counters sell by card, only while it is in.
import { z } from "zod";

export const bankingPackage = {
  id: "banking", name: "Banking",
  description: "Bank accounts for every agent, debit and credit cards, cash machines, card payments at every counter, wages paid from a place's till, and banking by phone.",
  icon: "bank",
} as const;

export const DEBIT_CARD = "debit card";
export const CREDIT_CARD = "credit card";

/** The package's defaults: what an agent's account opens with when its own Bank section sets nothing. */
export const bankingSettingsSchema = z.strictObject({
  balance: z.number().int().nonnegative(),
  creditLimit: z.number().int().nonnegative(),
});
export type BankingSettings = z.infer<typeof bankingSettingsSchema>;
export const DEFAULT_BANKING: BankingSettings = { balance: 100, creditLimit: 200 };

/** One agent's own account settings (the Bank section): left out where they match the package's defaults. */
export const personBankSchema = z.strictObject({
  balance: z.number().int().nonnegative().optional(),
  creditLimit: z.number().int().nonnegative().optional(),
});
export type PersonBank = z.infer<typeof personBankSchema>;

type Project = { liveSession?: Record<string, unknown> | undefined };

/** The project's banking settings, checked; undefined when Banking is not installed. */
export function readBanking(project: { liveSession?: { banking?: unknown } | undefined } | null | undefined): BankingSettings | undefined {
  const input = project?.liveSession?.banking;
  if (input === undefined) return undefined;
  const parsed = bankingSettingsSchema.safeParse(input);
  if (!parsed.success) throw Error("Banking needs a whole-number opening balance and credit limit.");
  return parsed.data;
}

export const bankingInstalled = (project: { liveSession?: { banking?: unknown } | undefined } | null | undefined): boolean =>
  project?.liveSession?.banking !== undefined;

export function installBanking(project: Project, settings: BankingSettings = DEFAULT_BANKING): void {
  if (bankingInstalled(project)) throw Error("Banking is already installed.");
  project.liveSession = { ...project.liveSession, banking: bankingSettingsSchema.parse(settings) };
}

/** Removes the package. Cards agents hold stay valid items; nothing offers them, and no account runs. */
export function removeBanking(project: Project): void {
  if (!project.liveSession) return;
  const rest = { ...project.liveSession };
  delete rest["banking"];
  project.liveSession = rest;
}

/** What an agent's account opens with: its own settings over the package's. */
export function openingBank(person: { bank?: PersonBank | undefined }, settings: BankingSettings): BankingSettings {
  return { balance: person.bank?.balance ?? settings.balance, creditLimit: person.bank?.creditLimit ?? settings.creditLimit };
}

/** Sets an agent's own account settings, leaving out what matches the package's defaults. */
export function setPersonBank(person: { bank?: PersonBank | undefined }, next: PersonBank, settings: BankingSettings): void {
  const merged = { ...person.bank, ...next };
  const bank: PersonBank = {
    ...(merged.balance !== undefined && merged.balance !== settings.balance && { balance: merged.balance }),
    ...(merged.creditLimit !== undefined && merged.creditLimit !== settings.creditLimit && { creditLimit: merged.creditLimit }),
  };
  personBankSchema.parse(bank);
  if (Object.keys(bank).length) person.bank = bank;
  else delete person.bank;
}
