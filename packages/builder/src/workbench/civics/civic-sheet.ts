// Pure summary helpers for the V33 Civic / Government docked sheet:
// builds the 3-step governance chain and constitution charter metrics from the open society.
import { civicRoles, governmentPlaceKinds, type Society } from "@noopolis/model";
import type { IconName } from "@noopolis/ui";

export interface CivicChainStep {
  icon: IconName;
  label: string;
  detail: string;
}

export interface CivicCharterSpec {
  key: string;
  value: string;
}

export interface CivicSheetSummary {
  subtitle: string;
  active: boolean;
  hallName: string | null;
  mayorName: string | null;
  councilCount: number;
  ruleCount: number;
  agendaCount: number;
  roleCount: number;
  chain: readonly CivicChainStep[];
  specs: readonly CivicCharterSpec[];
}

/** Summarizes the society's active government, seat, executive, council, and rulebook for the V33 Civic sheet. */
export function summarizeCivicSheet(project: Society): CivicSheetSummary {
  const civics = project.civics;
  const halls = project.teams.filter((team) => governmentPlaceKinds.includes(team.buildingUse ?? ""));
  const hall = project.teams.find((team) => team.id === civics?.government?.seat) ?? halls[0] ?? null;
  const mayor = project.people.find((person) => person.civicRole === "mayor") ?? null;
  const council = project.people.filter((person) => person.civicRole === "legislator");
  const ruleCount = civics?.rulebook.rules.length ?? 0;
  const agendaCount = civics?.agenda.length ?? 0;
  const roleCount = civicRoles(project).length;
  const active = Boolean(civics?.government || mayor || council.length > 0 || ruleCount > 0);

  const subtitle = hall
    ? `${active ? "Government active" : "Ready to seat"} · ${hall.name}`
    : `${project.name} · Civic charter`;

  const chain: CivicChainStep[] = [
    { icon: "bank", label: hall ? hall.name : "Town hall", detail: hall ? "Seat" : "Not placed" },
    { icon: "person", label: mayor ? mayor.name : "No mayor", detail: "Executive" },
    { icon: "document", label: `${ruleCount} ${ruleCount === 1 ? "rule" : "rules"}`, detail: council.length ? `${council.length} on council` : "Rulebook" },
  ];

  const specs: CivicCharterSpec[] = [
    { key: "Government", value: civics?.government?.name || `${project.name} Council` },
    { key: "Council seats", value: council.length > 0 ? `${council.length} seated` : "None seated" },
    { key: "Active laws", value: `${ruleCount} ${ruleCount === 1 ? "rule" : "rules"}` },
    { key: "Upcoming agenda", value: agendaCount > 0 ? `${agendaCount} queued` : "None" },
  ];

  return {
    subtitle,
    active,
    hallName: hall?.name ?? null,
    mayorName: mayor?.name ?? null,
    councilCount: council.length,
    ruleCount,
    agendaCount,
    roleCount,
    chain,
    specs,
  };
}

/** Who may change the rulebook: the mayor alone, or the mayor and the council. */
export function lawmaking(project: Society): { title: string; sub: string; shared: boolean } {
  const enact = new Set(civicRoles(project).filter((role) => role.permissions.includes("enact")).map((role) => role.id));
  const shared = enact.has("legislator");
  return enact.has("mayor") && !shared
    ? { title: "Mayor sets laws", sub: "Current · Executive authority", shared }
    : { title: shared ? "Mayor and council set laws" : "Council sets laws", sub: "Current · " + (shared ? "Shared authority" : "Legislative authority"), shared };
}
