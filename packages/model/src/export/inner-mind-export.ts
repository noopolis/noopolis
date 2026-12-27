// Lowers a person's Jungian inner mind (`person.mind.parts`) into a nested hierarchical Spawnfile team:
// `<p.id>-mind` with `lead: <p.id>`, `external: [<p.id>]`, private `#<p.id>-council`, `<p.id>-life` shared bank,
// optional Shadow-only `<p.id>-shadow` vault, bodiless inner-part agents, and Inner Council Protocol.
import { DEFAULT_RUNTIME } from "../project/agent-execution.ts";
import { innerParts, type MindPart } from "../project/inner-mind.ts";
import type { MemoryBinding, Network, Person, Society, Team } from "../project/schema.ts";

/** Consecutive turns one inner part may lead before arbitration rotates to another voice. */
export const INNER_COUNCIL_STREAK = 2;
/** Consecutive turns an inner part may go unheeded before breaking through and leading. */
export const INNER_COUNCIL_HELD_BACK = 8;

const MIND_PORT_START = 19100;
const SHADOW_NAME = /\bshadow\b/i;
const tokenEnvName = (memberId: string): string => `NOOPOLIS_${memberId.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_TOKEN`;
const withMoltnetSurface = (surfaces: Person["surfaces"], network: string, tokenId: string, roomId: string): Person["surfaces"] => {
  const existing = surfaces?.moltnet ?? [];
  return { ...surfaces, moltnet: [...existing, { network, auth: { token_id: tokenId }, rooms: { [roomId]: { wake: "all" } } }] };
};

export interface ExpandedMindPart { part: MindPart; agentId: string; isShadow: boolean }
export interface InnerMindExpansion { society: Society; protocols: Map<string, string>; partIds: Set<string> }

/** Whether a person carries inner parts that expand into a nested Spawnfile mind team. */
export const hasInnerMindExport = (person: Pick<Person, "mind">): boolean => innerParts(person).length > 0;
export const innerMindTeamId = (personId: string): string => `${personId}-mind`;
export const innerCouncilRoomId = (personId: string): string => `${personId}-council`;
export const innerLifeMemoryId = (personId: string): string => `${personId}-life`;
export const shadowVaultMemoryId = (personId: string): string => `${personId}-shadow`;

/** Relative POSIX directory ref from `fromDir` to `toDir` for cross-team links (e.g. `../home-nico/teams/nico-mind`). */
export function relativeTeamRef(fromDir: string, toDir: string): string {
  const fromParts = fromDir ? fromDir.split("/") : [], toParts = toDir ? toDir.split("/") : [];
  let shared = 0;
  while (shared < fromParts.length && shared < toParts.length && fromParts[shared] === toParts[shared]) shared += 1;
  const rel = [...Array.from({ length: fromParts.length - shared }, () => ".."), ...toParts.slice(shared)].join("/");
  return rel.startsWith(".") ? rel : `./${rel}`;
}

/** Sanitizes a part id into a Spawnfile-compliant `<personId>-<partId>` agent id (<= 64 chars). */
export function innerPartAgentId(personId: string, rawPartId: string): string {
  const slug = rawPartId.toLowerCase().normalize("NFKD").replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "part";
  const maxSlug = Math.max(1, 64 - personId.length - 1);
  return `${personId}-${slug.slice(0, maxSlug).replace(/-$/g, "") || "p"}`;
}

const oneLine = (value: string): string => value.replace(/\s+/gu, " ").replace(/\$\{/gu, "$ {").trim();
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function collectNetworkUsage(society: Society): { ports: Set<number>; ids: Set<string> } {
  const ports = new Set<number>();
  const ids = new Set<string>();
  for (const net of [...(society.networks ?? []), ...society.teams.flatMap((team) => team.networks ?? [])]) {
    if (net.id) ids.add(net.id);
    const port = net.server?.listen?.port;
    if (typeof port === "number" && Number.isInteger(port)) ports.add(port);
  }
  return { ports, ids };
}

function nextFreePort(used: Set<number>): number {
  let port = MIND_PORT_START;
  while (used.has(port)) port = port >= 65535 ? 1024 : port + 1;
  used.add(port);
  return port;
}

function nextFreeId(base: string, used: Set<string>): string {
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  used.add(id);
  return id;
}

const swapMember = (members: readonly string[] | undefined, from: string, to: string): string[] | undefined =>
  !members ? undefined : members.includes(from) ? [...new Set(members.map((m) => (m === from ? to : m)))] : [...members];

function rewriteParentReferences(team: Team, personId: string, mindTeamId: string): Team {
  const leadId = team.mode === "hierarchical" && team.leadId === personId ? mindTeamId : team.leadId;
  const networks = team.networks?.map((net) => ({
    ...net,
    ...(net.rooms ? { rooms: net.rooms.map((r) => ({ ...r, ...(r.members ? { members: swapMember(r.members, personId, mindTeamId) } : {}) })) } : {}),
  }));
  const memory = team.memory?.map((binding) => {
    const access = binding["access"];
    if (!isRecord(access) || !Array.isArray(access["members"])) return binding;
    const raw = access["members"].filter((entry): entry is string => typeof entry === "string");
    return raw.includes(personId) ? { ...binding, access: { ...access, members: swapMember(raw, personId, mindTeamId) } } : binding;
  });
  return { ...team, leadId, ...(networks ? { networks } : {}), ...(memory ? { memory } : {}) };
}

function partAgentsDoc(
  person: Pick<Person, "id" | "name">,
  expanded: ExpandedMindPart,
  teamId: string,
  roomId: string,
  lifeBankId: string,
  shadowBankId: string | undefined,
): string {
  const personName = person.name.replace(/\n+/g, " ");
  const partName = expanded.part.name.replace(/\n+/g, " ");
  const memoryLine = expanded.isShadow && shadowBankId
    ? `You may read and write both the shared inner-life bank \`${lifeBankId}\` and your exclusive Shadow vault \`${shadowBankId}\` (no other part and not even \`${person.id}\` has access to \`${shadowBankId}\`).`
    : `You share the inner-life bank \`${lifeBankId}\` with \`${person.id}\` and the other inner parts.`;
  return [
    `# ${personName} — ${partName}`,
    "",
    `Agent id: \`${expanded.agentId}\`. Bodiless inner part of \`${person.id}\` (${personName}) inside nested mind team \`${teamId}\`.`,
    "",
    "## Voice",
    "",
    expanded.part.voice.trim() || `Speak from the standpoint of ${partName}.`,
    "",
    "## Council Role & Boundaries",
    "",
    `- Speak ONLY inside the private council room \`#${roomId}\`. Never speak in external rooms or act directly in the physical world; \`${person.id}\` is the sole external representative.`,
    "- Offer concise, honest counsel in solicitation order when convened, pushing for what your standpoint wants and voicing open dissent rather than collapsing into premature consensus.",
    `- ${memoryLine}`,
    "",
  ].join("\n");
}

const partSoulDoc = (person: Pick<Person, "name">, part: MindPart): string =>
  `# ${part.name.replace(/\n+/g, " ")} (${person.name.replace(/\n+/g, " ")})\n\n${part.voice.trim() || `You are ${part.name}, an inner voice of ${person.name}.`}\n`;

/** Markdown body for the `## Inner Council Protocol` section appended to the physical representative's AGENTS.md. */
export function innerCouncilProtocolDoc(
  person: Pick<Person, "id" | "name">,
  parts: readonly ExpandedMindPart[],
  teamId: string,
  shadowPartIds: readonly string[],
): string {
  const roomId = innerCouncilRoomId(person.id);
  const lifeBankId = innerLifeMemoryId(person.id);
  const order = parts.map((entry, i) => `${i + 1}. **${entry.part.name}** (\`${entry.agentId}\`)`).join("\n");
  const vaultNote = shadowPartIds.length
    ? ` The Shadow vault \`${shadowVaultMemoryId(person.id)}\` is private to ${shadowPartIds.map((id) => `\`${id}\``).join(", ")} alone.`
    : "";
  return [
    `You are the sole physical actor and external representative (\`external: ["${person.id}"]\`) of your nested inner-mind team \`${teamId}\`. Your inner parts are bodiless and convene privately in \`#${roomId}\` using shared memory \`${lifeBankId}\`.${vaultNote}`,
    "",
    "### Solicitation order",
    "",
    "Before speaking aloud or committing to a consequential external action, solicit each inner part once in order so later voices hear earlier pushes:",
    "",
    order,
    "",
    "### Dissent & turn arbitration",
    "",
    "- **Dissent**: Invite each part to push for what it genuinely wants and disagree openly with earlier voices rather than echoing them.",
    `- **Turn arbitration (\`STREAK = ${INNER_COUNCIL_STREAK}\`)**: Track which inner part you followed on recent turns. Once any single part has led \`STREAK = ${INNER_COUNCIL_STREAK}\` consecutive turns, rotate to a different part on the next turn so no voice monopolizes your speech.`,
    `- **Shadow breakthrough (\`HELD_BACK = ${INNER_COUNCIL_HELD_BACK}\`)**: Track how many consecutive turns each part has gone unheeded. Whenever a part — especially Shadow — has been held back for \`HELD_BACK = ${INNER_COUNCIL_HELD_BACK}\` turns without leading, it breaks through and leads the next turn (longest-unheeded first on a tie).`,
  ].join("\n");
}

function expandPersonParts(person: Person): ExpandedMindPart[] {
  const used = new Set<string>([person.id.toLowerCase()]);
  return innerParts(person).map((part) => {
    const base = innerPartAgentId(person.id, part.id);
    let agentId = base;
    for (let n = 2; used.has(agentId.toLowerCase()); n += 1) agentId = `${base.slice(0, 64 - String(n).length - 1)}-${n}`;
    used.add(agentId.toLowerCase());
    return { part, agentId, isShadow: part.id.trim().toLowerCase() === "shadow" || SHADOW_NAME.test(part.name) };
  });
}

/**
 * Expands every person with `mind.parts` into a nested hierarchical `<p.id>-mind` Spawnfile team with private
 * council network, shared inner-life bank, Shadow-only vault (when present), and bodiless inner-part agents.
 * Returns the original society untouched when no person has inner parts.
 */
export function expandInnerMinds(society: Society): InnerMindExpansion {
  const protocols = new Map<string, string>();
  const partIds = new Set<string>();
  if (!Array.isArray(society.people) || !Array.isArray(society.teams) || !society.people.some(hasInnerMindExport)) {
    return { society, protocols, partIds };
  }
  const teams = society.teams.map((team) => ({ ...team }));
  const teamIndex = new Map(teams.map((team, index) => [team.id, index]));
  const { ports, ids: netIds } = collectNetworkUsage(society);
  const nextPeople: Person[] = [];

  for (const person of society.people) {
    if (!hasInnerMindExport(person)) { nextPeople.push(person); continue; }
    const mindTeamId = innerMindTeamId(person.id);
    const primaryParentId = person.teamIds[0] ?? society.rootGroupId ?? null;
    const expandedParts = expandPersonParts(person);
    const partAgentIds = expandedParts.map((entry) => entry.agentId);
    const shadowPartIds = expandedParts.filter((entry) => entry.isShadow).map((entry) => entry.agentId);
    const councilMembers = [person.id, ...partAgentIds];
    const roomId = innerCouncilRoomId(person.id);
    const lifeBankId = innerLifeMemoryId(person.id);
    const shadowBankId = shadowPartIds.length ? shadowVaultMemoryId(person.id) : undefined;

    for (const parentTeamId of person.teamIds) {
      const idx = teamIndex.get(parentTeamId);
      const parentTeam = idx === undefined ? undefined : teams[idx];
      if (idx === undefined || !parentTeam) continue;
      const rewritten = rewriteParentReferences(parentTeam, person.id, mindTeamId);
      if (parentTeamId !== primaryParentId) {
        const linked = Array.isArray(rewritten["linkedTeams"]) ? rewritten["linkedTeams"].filter((v): v is string => typeof v === "string") : [];
        teams[idx] = { ...rewritten, linkedTeams: [...new Set([...linked, mindTeamId])] };
      } else {
        teams[idx] = rewritten;
      }
    }

    const councilNetworkId = nextFreeId(mindTeamId, netIds);
    const councilNetwork: Network = {
      id: councilNetworkId,
      name: `${oneLine(person.name)} inner mind`,
      provider: "moltnet",
      server: {
        mode: "managed",
        listen: { bind: "127.0.0.1", port: nextFreePort(ports) },
        auth: {
          mode: "bearer",
          public_read: false,
          agent_registration: "disabled",
          client: { token_id: person.id },
          tokens: councilMembers.map((member) => ({
            id: member,
            secret: tokenEnvName(member),
            scopes: ["attach", "observe", "write"],
            agents: [member],
          })),
        },
        store: { kind: "memory" },
        human_ingress: false,
        direct_messages: false,
      },
      rooms: [{ id: roomId, name: `${oneLine(person.name)} inner council`, visibility: "private", write_policy: "members", members: councilMembers }],
    };

    const memory: MemoryBinding[] = [
      { id: lifeBankId, store: { kind: "sqlite" }, access: { members: councilMembers } },
      ...(shadowBankId ? [{ id: shadowBankId, store: { kind: "sqlite" }, access: { members: shadowPartIds } }] : []),
    ];

    teamIndex.set(mindTeamId, teams.length);
    teams.push({
      id: mindTeamId,
      name: `${person.name} inner mind`,
      parentId: primaryParentId,
      color: "blue",
      description: `Private inner mind of ${oneLine(person.name)}; ${person.id} is the sole external representative.`,
      mode: "hierarchical",
      leadId: person.id,
      external: [person.id],
      dynamics: `Inner parts convene in #${roomId} in order, voice dissent, rotate after STREAK = ${INNER_COUNCIL_STREAK}, and break through after HELD_BACK = ${INNER_COUNCIL_HELD_BACK}.`,
      groupType: "Mind",
      networks: [councilNetwork],
      memory,
    });

    nextPeople.push({
      ...person,
      teamIds: [mindTeamId],
      surfaces: withMoltnetSurface(person.surfaces, councilNetworkId, person.id, roomId),
      ...(person.toolContext !== undefined && person.toolContext === primaryParentId ? { toolContext: mindTeamId } : {}),
    });
    protocols.set(person.id, innerCouncilProtocolDoc(person, expandedParts, mindTeamId, shadowPartIds));

    for (const expanded of expandedParts) {
      partIds.add(expanded.agentId);
      nextPeople.push({
        id: expanded.agentId,
        name: `${person.name} — ${expanded.part.name}`,
        role: `${oneLine(expanded.part.name)} inner part of ${oneLine(person.name)}`,
        story: "", goal: "", instructions: "",
        teamIds: [mindTeamId], toolContext: "@none", tools: [],
        runtime: person.runtime ?? DEFAULT_RUNTIME,
        surfaces: withMoltnetSurface(undefined, councilNetworkId, expanded.agentId, roomId),
        ...(person.execution !== undefined ? { execution: person.execution } : {}),
        prompt: partAgentsDoc(person, expanded, mindTeamId, roomId, lifeBankId, shadowBankId),
        soul: partSoulDoc(person, expanded.part),
      });
    }
  }
  return { society: { ...society, teams, people: nextPeople }, protocols, partIds };
}
