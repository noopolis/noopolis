// The civic order in a Spawnfile export. Spawnfile v0.1 has no fields for rank, reporting lines or permissions,
// so the order is written where the spec puts coordination rules beyond the manifest (SPEC 4.1, 4.7): the top
// TEAM.md and each holder's AGENTS.md. The rulebook reaches agents as a documented MCP surface: a stdio server
// in a read-only bundle (SPEC 2.1.1, 2.3) with the tools its role allows. The server checks the role too.
import payload from "./rulebook-payload.json" with { type: "json" };
import type { Person, Society } from "../project/schema.ts";
import type { AgentManifest } from "../project/tool-wiring.ts";
import { tarArchive } from "../export/tar.ts";
import { assignedCameraIds } from "./civics-policing.ts";
import { civicRoles, roleOf, ruleSentence } from "./civics-rules.ts";
import { permissionLabels, type CivicPermission, type CivicRole } from "./civics-schema.ts";

export const civicsTar = "infrastructure/civics.tar";
export const rulebookServer = "rulebook";
const mount = "./.noopolis-civics";
const toolsFor: Readonly<Record<CivicPermission, readonly string[]>> = {
  read: ["read_rulebook"], enact: ["change_rule"], enforce: ["report_violation", "list_reports"], judge: ["list_reports"],
};

/** The rulebook tools a person's role allows; none without civics or a role. */
export function rulebookTools(project: Pick<Society, "civics">, person: Pick<Person, "civicRole">): string[] {
  const role = project.civics ? roleOf(project, person) : undefined;
  return [...new Set(role?.permissions.flatMap((permission) => toolsFor[permission]) ?? [])];
}

/** What the rulebook server reads: the catalog, who holds which role, the government and the opening code. */
export function rulebookData(project: Society): string {
  const civics = project.civics;
  if (!civics) return "";
  const holdersById = Object.fromEntries(project.people.flatMap((p) => (roleOf(project, p) ? [[p.id, p.civicRole]] : [])));
  return JSON.stringify({ name: civics.rulebook.name, roles: civics.roles, holders: holdersById, rules: civics.rulebook.rules,
    ...(civics.government ? { government: civics.government } : {}),
    ...(civics.policing ? { policing: civics.policing } : {}) }, null, 2) + "\n";
}

/** The bundle every rulebook user mounts: the server and its data. */
export const civicsBundle = (project: Society): Uint8Array =>
  tarArchive({ "rulebook-mcp.mjs": payload["rulebook-mcp.mjs"], "rulebook.json": rulebookData(project) });

/** Adds the rulebook server and its bundle to an agent manifest. Returns false when the agent gets no tool. */
export function wireRulebook(project: Society, person: Person, manifest: AgentManifest): boolean {
  const tools = rulebookTools(project, person);
  if (!tools.length) return false;
  if (person.tools.some((tool) => tool.name === rulebookServer))
    throw Error(person.name + " already has a tool named " + rulebookServer + "; rename it to give the agent the rulebook.");
  const environment = manifest.environment ?? { mcp_servers: [] };
  environment.mcp_servers.push({
    name: rulebookServer, transport: "stdio", command: "node", args: ["${workspace}/.noopolis-civics/rulebook-mcp.mjs"],
    env: { RULEBOOK_AGENT: "${agent.name}", RULEBOOK_DATA: "${workspace}/.noopolis-civics/rulebook.json",
      RULEBOOK_JOURNAL: "${workspace}/civic-journal.jsonl" },
    tools,
  });
  manifest.environment = environment;
  manifest.workspace.resources = [...manifest.workspace.resources ?? [],
    { id: "noopolis-civics", kind: "bundle", source: "../../" + civicsTar, mount, mode: "readonly" }];
  return true;
}

const name = (text: string) => text.replace(/\s+/gu, " ");
const roleLabel = (role: CivicRole) => name(role.name) + " (`" + role.id + "`)";
const may = (role: CivicRole) => role.permissions.map((p) => permissionLabels[p].toLowerCase()).join(", ") || "nothing beyond their work";

/** The civic order for the top team's TEAM.md: government, roles by rank and the opening rulebook. */
export function civicOrderDoc(project: Society): string {
  const civics = project.civics;
  if (!civics) return "";
  const roles = [...civicRoles(project)].sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  const lines: string[] = [];
  if (civics.government) {
    const seat = project.teams.find((team) => team.id === civics.government?.seat);
    lines.push("Government: " + name(civics.government.name) + ", seated in `" + civics.government.seat + "`" +
      (seat ? " (" + name(seat.name) + ")" : "") + ". Its members with the right to enact change the rulebook directly; there is no vote.", "");
  }
  lines.push("Roles by rank (1 is highest):", "");
  for (const role of roles) {
    const superior = roles.find((r) => r.id === role.reportsTo);
    const members = project.people.filter((p) => p.civicRole === role.id).map((p) => "`" + p.id + "`");
    lines.push("- Rank " + role.rank + ", " + roleLabel(role) + (superior ? ", reports to " + roleLabel(superior) : ", reports to no one") +
      ". May " + may(role) + "." + (members.length ? " Held by " + members.join(", ") + "." : ""));
  }
  lines.push("", name(civics.rulebook.name) + " at the start, read and changed through the `" + rulebookServer + "` tool:", "");
  for (const rule of civics.rulebook.rules) lines.push("- `" + rule.id + "` v" + rule.version + ": " + ruleSentence(rule, civics.roles));
  if (!civics.rulebook.rules.length) lines.push("- No rules yet.");
  return lines.join("\n");
}

/** A holder's civic role for their AGENTS.md: rank, superior, permissions and the tools that go with them. */
export function civicRoleDoc(project: Society, person: Person): string {
  const role = project.civics ? roleOf(project, person) : undefined;
  if (!role) return "";
  const superior = civicRoles(project).find((r) => r.id === role.reportsTo);
  const above = superior ? project.people.filter((p) => p.civicRole === superior.id).map((p) => "`" + p.id + "`") : [];
  const tools = rulebookTools(project, person).map((tool) => "`" + tool + "`").join(", ");
  const cameras = assignedCameraIds(project, person.id).map((id) => "`" + id + "`").join(", ");
  return [
    "You are " + roleLabel(role) + ", rank " + role.rank + ".",
    superior ? "You report to " + roleLabel(superior) + (above.length ? ": " + above.join(", ") + "." : ", a role no one holds yet.") : "You report to no one.",
    "You may " + may(role) + ".",
    ...(tools ? ["Use the `" + rulebookServer + "` tool (" + tools + ") to do so."] : []),
    ...(cameras ? ["Assigned simulated cameras: " + cameras + "."] : []),
  ].join(" ");
}
