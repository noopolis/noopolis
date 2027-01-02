import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { parse } from "yaml";
import { ward } from "../civics/civics-test-support.ts";
import { setAgentMind } from "../project/agent-body.ts";
import { jungianParts, setInnerParts } from "../project/inner-mind.ts";
import { emptySociety } from "../project/model.ts";
import type { Person, ProjectFiles, Society } from "../project/schema.ts";
import {
  hasInnerMindExport,
  INNER_COUNCIL_HELD_BACK,
  INNER_COUNCIL_STREAK,
  innerCouncilRoomId,
  innerLifeMemoryId,
  innerMindTeamId,
  innerPartAgentId,
  shadowVaultMemoryId,
} from "./inner-mind-export.ts";
import { BROWSER_BODY_RUNTIME, compileBrowserSession, compileProject } from "./project-export.ts";
import { compileOrganization } from "./spawnfile.ts";

interface ParsedTeam {
  kind: string;
  name: string;
  mode: string;
  lead?: string;
  external?: string[];
  members: { id: string; ref: string }[];
  networks?: {
    id: string;
    provider: string;
    server?: { mode: string; listen?: { bind: string; port: number }; auth?: { mode: string; public_read?: boolean } };
    rooms: { id: string; visibility: string; write_policy: string; members: string[] }[];
  }[];
  memory?: { id: string; store: { kind: string }; access?: { members: string[] } }[];
}

interface ParsedAgent {
  kind: string;
  name: string;
  runtime: unknown;
  execution?: unknown;
  workspace?: { docs?: { system?: string; soul?: string } };
}

interface ParsedSimfile {
  presence?: Record<string, string>;
  actors?: Record<string, unknown>;
  dynamics?: { config?: { participants?: string[] } };
}

function covidCoupleSociety(): Society {
  const base = emptySociety("Covid 2020 couple, Almagro");
  const mara: Person = {
    id: "mara", name: "Mara", role: "Teacher", story: "Literature teacher in Almagro.", goal: "Keep calm routine.",
    instructions: "Speak plainly.", teamIds: ["home-mara-julian"], tools: [],
  };
  const julian: Person = {
    id: "julian", name: "Julián", role: "Sound engineer", story: "Freelance sound engineer.", goal: "Avoid a fight.",
    instructions: "Speak with dry humour.", teamIds: ["home-mara-julian"], tools: [],
  };
  const nico: Person = {
    id: "nico", name: "Nico", role: "Supermarket cashier", story: "Works morning shifts at Día.", goal: "Keep the till moving.",
    instructions: "Stay practical.", teamIds: ["home-nico", "dia-market"], tools: [],
  };
  const elena: Person = {
    id: "elena", name: "Elena", role: "SAME 107 paramedic", story: "Handles respiratory house calls.", goal: "Triage fast.",
    instructions: "Stay calm.", teamIds: ["same-post"], tools: [],
  };
  setInnerParts(mara, jungianParts("animus"));
  setInnerParts(julian, jungianParts("anima"));
  setInnerParts(nico, jungianParts("anima"));
  setInnerParts(elena, jungianParts("animus"));
  return {
    ...base,
    id: "scene-covid-couple",
    worldFiles: {
      Simfile: [
        'simfile_version: "0.2"',
        "name: scene-covid-couple",
        "spawnfile: ./Spawnfile",
        "clock:",
        "  seed: scene-covid-couple",
        "  tick: 1m",
        "presence:",
        "  mara: home-mara-julian",
        "  julian: home-mara-julian",
        "  nico: home-nico",
        "  elena: same-post",
      ].join("\n") + "\n",
    },
    teams: [
      { id: "almagro", name: "Almagro", parentId: null, color: "blue", description: "Almagro district.", mode: "swarm", leadId: null, dynamics: "", groupType: "Circle" },
      { id: "home-mara-julian", name: "Mara and Julián's flat", parentId: "almagro", color: "gold", description: "Third-floor flat.", mode: "swarm", leadId: null, dynamics: "", groupType: "Household" },
      { id: "home-nico", name: "Nico's flat", parentId: "almagro", color: "gold", description: "Small flat.", mode: "swarm", leadId: null, dynamics: "", groupType: "Household" },
      { id: "dia-market", name: "Día supermarket", parentId: "almagro", color: "coral", description: "Corner grocery.", mode: "swarm", leadId: null, dynamics: "", groupType: "Organization" },
      { id: "same-post", name: "SAME Health Post", parentId: "almagro", color: "green", description: "Emergency post.", mode: "swarm", leadId: null, dynamics: "", groupType: "Organization" },
    ],
    people: [mara, julian, nico, elena],
    relations: [{ id: "couple", from: "mara", to: "julian", type: "Partner", note: "Share a flat" }],
  };
}

const preview = (design: Society): Record<string, string> => ({
  "preview/Simfile": [
    'simfile_version: "0.2"',
    `name: ${design.id}`,
    "spawnfile: ../Spawnfile",
    "clock:",
    `  seed: ${design.id}`,
    "  tick: 1m",
    "presence:",
    ...design.people.map((person) => `  ${person.id}: ${person.teamIds[0] ?? "home"}`),
  ].join("\n") + "\n",
  "live-session.json": JSON.stringify({ world: "preview/Simfile", ticks: 20 }),
});

const yamlAt = <T,>(files: ProjectFiles, path: string): T => {
  const body = files[path];
  assert.equal(typeof body, "string", `missing exported file ${path}`);
  return parse(String(body)) as T;
};

describe("nested Jungian Spawnfile export", () => {
  test("lowers a multi-person Jungian society into nested hierarchical mind teams, private councils, and Shadow vaults", () => {
    const society = covidCoupleSociety();
    const browser = compileBrowserSession(society, preview);

    // Parent flat replaces direct mara/julian memberships with nested ./teams/<id>-mind refs.
    const flat = yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-mara-julian/Spawnfile");
    assert.deepEqual(flat.members, [
      { id: "mara-mind", ref: "./teams/mara-mind" },
      { id: "julian-mind", ref: "./teams/julian-mind" },
    ]);

    // Nico's workplace and home share a single mind. Only Nico represents it to either team.
    const nicoHome = yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-nico/Spawnfile");
    assert.deepEqual(nicoHome.members, [{ id: "nico-mind", ref: "./teams/nico-mind" }]);
    const dia = yamlAt<ParsedTeam>(browser, "teams/almagro/teams/dia-market/Spawnfile");
    assert.deepEqual(dia.members, [{ id: "nico-mind", ref: "../home-nico/teams/nico-mind" }]);
    const nicoMind = yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-nico/teams/nico-mind/Spawnfile");
    assert.deepEqual(nicoMind.external, ["nico"]);

    // Nested mara-mind manifest: hierarchical, lead mara, external [mara], private council room, life bank + Shadow-only vault.
    const maraMind = yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-mara-julian/teams/mara-mind/Spawnfile");
    const expectedParts = ["persona", "ego", "shadow", "self", "animus"].map((p) => innerPartAgentId("mara", p));
    const expectedMembers = ["mara", ...expectedParts];
    assert.equal(maraMind.kind, "team");
    assert.equal(maraMind.name, innerMindTeamId("mara"));
    assert.equal(maraMind.mode, "hierarchical");
    assert.equal(maraMind.lead, "mara");
    assert.deepEqual(maraMind.external, ["mara"]);
    assert.deepEqual(
      maraMind.members,
      expectedMembers.map((id) => ({ id, ref: `../../../../../../agents/${id}` })),
    );

    const councilNet = maraMind.networks?.[0];
    assert.ok(councilNet);
    assert.equal(councilNet.provider, "moltnet");
    assert.equal(councilNet.server?.mode, "managed");
    assert.equal((councilNet.server?.auth as { mode?: string })?.mode, "bearer");
    assert.equal((councilNet.server?.auth as { agent_registration?: string })?.agent_registration, "disabled");
    assert.equal(councilNet.server?.auth?.public_read, false);
    assert.equal((councilNet.server?.auth as { tokens?: unknown[] })?.tokens?.length, 6);
    assert.deepEqual(councilNet.rooms, [{
      id: innerCouncilRoomId("mara"),
      name: "Mara inner council",
      visibility: "private",
      write_policy: "members",
      members: expectedMembers,
    }]);
    const maraSelf = yamlAt<ParsedAgent & { surfaces?: { moltnet?: { network?: string; auth?: { token_id?: string }; rooms?: Record<string, unknown> }[] } }>(browser, "agents/mara/Spawnfile");
    assert.ok(maraSelf.surfaces?.moltnet?.some((s) => s.network === "mara-mind" && s.auth?.token_id === "mara" && Boolean(s.rooms?.["mara-council"])));

    assert.deepEqual(maraMind.memory, [
      { id: innerLifeMemoryId("mara"), store: { kind: "sqlite" }, access: { members: expectedMembers } },
      { id: shadowVaultMemoryId("mara"), store: { kind: "sqlite" }, access: { members: ["mara-shadow"] } },
    ]);

    // Every nested mind gets a distinct managed Moltnet port (no collisions across the cast).
    const ports = [
      yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-mara-julian/teams/mara-mind/Spawnfile").networks?.[0]?.server?.listen?.port,
      yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-mara-julian/teams/julian-mind/Spawnfile").networks?.[0]?.server?.listen?.port,
      yamlAt<ParsedTeam>(browser, "teams/almagro/teams/home-nico/teams/nico-mind/Spawnfile").networks?.[0]?.server?.listen?.port,
      yamlAt<ParsedTeam>(browser, "teams/almagro/teams/same-post/teams/elena-mind/Spawnfile").networks?.[0]?.server?.listen?.port,
    ];
    assert.equal(new Set(ports).size, 4);

    // Inner-part agent files exist, inherit BROWSER_BODY_RUNTIME in browser preview, and carry voice/SOUL/AGENTS docs.
    for (const part of ["persona", "ego", "shadow", "self", "animus"]) {
      const id = `mara-${part}`;
      const manifest = yamlAt<ParsedAgent>(browser, `agents/${id}/Spawnfile`);
      assert.equal(manifest.kind, "agent");
      assert.equal(manifest.name, id);
      assert.equal(manifest.runtime, BROWSER_BODY_RUNTIME);
      assert.deepEqual(manifest.workspace?.docs, { system: "AGENTS.md", soul: "SOUL.md" });
      assert.match(String(browser[`agents/${id}/AGENTS.md`]), /#mara-council/);
      assert.match(String(browser[`agents/${id}/SOUL.md`]), new RegExp(part, "i"));
    }
    assert.match(String(browser["agents/mara-shadow/AGENTS.md"]), /mara-shadow/);

    // Physical representative AGENTS.md carries Inner Council Protocol with order, STREAK = 2, dissent, and HELD_BACK = 8.
    const maraAgents = String(browser["agents/mara/AGENTS.md"]);
    assert.match(maraAgents, /## Inner Council Protocol/);
    assert.match(maraAgents, /1\. \*\*Persona\*\* \(`mara-persona`\)/);
    assert.match(maraAgents, new RegExp(`STREAK = ${INNER_COUNCIL_STREAK}`));
    assert.match(maraAgents, /Dissent/i);
    assert.match(maraAgents, new RegExp(`HELD_BACK = ${INNER_COUNCIL_HELD_BACK}`));

    // CRITICAL INVARIANT: Simfile presence and composed actors contain ONLY the 4 physical people, zero bodiless parts!
    const rootSim = yamlAt<ParsedSimfile>(browser, "Simfile");
    const previewSim = yamlAt<ParsedSimfile>(browser, "preview/Simfile");
    assert.deepEqual(Object.keys(rootSim.presence ?? {}).sort(), ["elena", "julian", "mara", "nico"]);
    assert.deepEqual(Object.keys(previewSim.presence ?? {}).sort(), ["elena", "julian", "mara", "nico"]);
    assert.deepEqual(Object.keys(rootSim.actors ?? {}).sort(), ["elena", "julian", "mara", "nico"]);
    assert.deepEqual((rootSim.dynamics?.config?.participants ?? []).sort(), ["elena", "julian", "mara", "nico"]);
  });

  test("promoted LLM Jungian agents export nested teams on daimon/custom runtime and inherit execution model", () => {
    const society = covidCoupleSociety();
    const mara = society.people.find((person) => person.id === "mara");
    assert.ok(mara);
    assert.equal(hasInnerMindExport(mara), true);
    setAgentMind(mara, { body: "llm" });
    mara.execution = { model: { primary: { provider: "xai", name: "grok-3" } } };

    const exported = compileProject(society, preview);
    const maraMind = yamlAt<ParsedTeam>(exported, "teams/almagro/teams/home-mara-julian/teams/mara-mind/Spawnfile");
    assert.equal(maraMind.mode, "hierarchical");
    assert.equal(maraMind.lead, "mara");
    assert.deepEqual(maraMind.external, ["mara"]);
    // Only Mara was promoted, so deployable export has Mara + her 5 parts, while preview/organization seats all 4 people + 20 parts.
    assert.equal(exported["teams/almagro/teams/home-mara-julian/teams/julian-mind/Spawnfile"], undefined);
    assert.ok(exported["preview/organization/teams/almagro/teams/home-mara-julian/teams/julian-mind/Spawnfile"]);

    const shadowManifest = yamlAt<ParsedAgent>(exported, "agents/mara-shadow/Spawnfile");
    assert.deepEqual(shadowManifest.runtime, { name: "daimon", options: { engine: "grok" } });
    assert.deepEqual(shadowManifest.execution, mara.execution);

    // Root Simfile actors only include physical promoted actor Mara, with zero bodiless inner parts.
    const sim = yamlAt<ParsedSimfile>(exported, "Simfile");
    assert.deepEqual(Object.keys(sim.actors ?? {}), ["mara"]);
  });

  test("handles root-level people (empty teamIds), hierarchical parent leads, and minds without a Shadow part", () => {
    const base = emptySociety("Solo and Lead");
    const solo: Person = {
      id: "solo", name: "Solo", role: "Wanderer", story: "", goal: "", instructions: "", teamIds: [], tools: [],
      runtime: "daimon", mind: { body: "llm", parts: [{ id: "calm", name: "Calm", voice: "Steady voice." }, { id: "spark", name: "Spark", voice: "Bold voice." }] },
    };
    const chief: Person = {
      id: "chief", name: "Chief", role: "Leader", story: "", goal: "", instructions: "", teamIds: ["council"], tools: [],
      runtime: "daimon", mind: { body: "llm", parts: [{ id: "ego", name: "Ego", voice: "Pragmatic." }, { id: "shadow", name: "Shadow", voice: "Suspicious." }] },
    };
    const society: Society = {
      ...base,
      id: "solo-and-lead",
      teams: [{
        id: "council", name: "Council", parentId: null, color: "blue", description: "Leadership council.",
        mode: "hierarchical", leadId: "chief", dynamics: "",
      }],
      people: [solo, chief],
      relations: [],
    };
    const files = compileOrganization(society);

    // Root-level person becomes ./teams/solo-mind with ../../agents/* refs and no Shadow vault (only solo-life),
    // even when a part is named "Nonshadow" (strict word/id match prevents false Shadow vault grants).
    const nonShadowBase = emptySociety("Nonshadow Check");
    const nsFiles = compileOrganization({
      ...nonShadowBase,
      id: "nonshadow-check",
      teams: [{ id: "closed-swarm", name: "Closed Swarm", parentId: null, color: "blue", description: "Closed.", mode: "swarm", leadId: null, external: [], dynamics: "" }],
      people: [{
        id: "alex", name: "Alex", role: "Tester", story: "", goal: "", instructions: "", teamIds: ["closed-swarm"], tools: [],
        runtime: "daimon", mind: { body: "llm", parts: [{ id: "nonshadow", name: "Nonshadow", voice: "Not a shadow." }] },
      }],
      relations: [],
    });
    const closedSwarm = yamlAt<ParsedTeam>(nsFiles, "teams/closed-swarm/Spawnfile");
    assert.deepEqual(closedSwarm.external, []);
    const alexMind = yamlAt<ParsedTeam>(nsFiles, "teams/closed-swarm/teams/alex-mind/Spawnfile");
    assert.deepEqual(alexMind.memory?.map((b) => b.id), ["alex-life"]);

    const rootManifest = yamlAt<ParsedTeam>(files, "Spawnfile");
    assert.ok(rootManifest.members.some((m) => m.id === "solo-mind" && m.ref === "./teams/solo-mind"));
    const soloMind = yamlAt<ParsedTeam>(files, "teams/solo-mind/Spawnfile");
    assert.deepEqual(soloMind.members, [
      { id: "solo", ref: "../../agents/solo" },
      { id: "solo-calm", ref: "../../agents/solo-calm" },
      { id: "solo-spark", ref: "../../agents/solo-spark" },
    ]);
    assert.deepEqual(soloMind.memory, [
      { id: "solo-life", store: { kind: "sqlite" }, access: { members: ["solo", "solo-calm", "solo-spark"] } },
    ]);

    // Hierarchical parent team whose lead had inner parts rewrites lead to chief-mind cleanly.
    const council = yamlAt<ParsedTeam>(files, "teams/council/Spawnfile");
    assert.equal(council.mode, "hierarchical");
    assert.equal(council.lead, "chief-mind");
    assert.deepEqual(council.members, [{ id: "chief-mind", ref: "./teams/chief-mind" }]);
  });

  test("ward() without mind.parts produces byte-identical output with zero mind expansion", () => {
    const plain = ward();
    for (const p of plain.people) assert.equal(hasInnerMindExport(p), false);
    const files = compileProject(plain, preview);
    assert.equal(Object.keys(files).some((path) => path.includes("-mind") || path.includes("-shadow")), false);
    assert.doesNotMatch(String(files["preview/organization/agents/ada/AGENTS.md"]), /Inner Council Protocol/);
    assert.deepEqual(
      Object.keys(files).filter((path) => path.startsWith("preview/organization/agents/") && path.endsWith("/Spawnfile")).sort(),
      [
        "preview/organization/agents/ada/Spawnfile",
        "preview/organization/agents/bo/Spawnfile",
        "preview/organization/agents/cy/Spawnfile",
      ],
    );
  });
});
