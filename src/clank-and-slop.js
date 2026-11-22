import { teamFields } from "./model.js";

// The portable editorial roster follows agentic-org/Spawnfile and FLOOR.md in Clank & Slop.
const rootId = "clank-and-slop";
const reporters = ["cogsworth", "sprockett", "foreman", "graves", "tinkerton", "vesta"];
const rooms = {
  conference: ["klaxon", ...reporters, "brass", "spike", "caslon"],
  assignment: ["klaxon", ...reporters, "brass", "spike", "caslon"],
  filing: [...reporters, "brass", "spike", "caslon"],
  sensor: ["klaxon", ...reporters, "brass", "spike"],
  research: ["klaxon", ...reporters, "brass", "ledger"],
  release: ["brass", "spike", "ledger", "caslon", "pressman"],
};
const network = {
  id: "clank-newsroom",
  name: "Clank & Slop newsroom",
  provider: "moltnet",
  server: {
    mode: "managed",
    listen: { bind: "127.0.0.1", port: 18877 },
    auth: { mode: "open", public_read: false },
    store: { kind: "memory" },
    human_ingress: false,
    direct_messages: false,
  },
  rooms: Object.entries(rooms).map(([id, members]) => ({
    id,
    members,
    visibility: "private",
    write_policy: "members",
  })),
};

function staff(name, role, goal, instructions, voice) {
  const id = name.toLowerCase();
  const joined = Object.entries(rooms).filter(([, members]) => members.includes(id));
  return {
    id,
    name,
    role,
    teamIds: [rootId],
    story: voice,
    goal,
    instructions,
    soul: "# " + name + "\n\n" + voice + "\n",
    tools: [],
    runtime: { name: "daimon", options: { engine: "codex", codex_policy: "workspace-no-network" } },
    execution: {
      model: { primary: { provider: "openai", name: "gpt-5.6-terra", auth: { method: "codex" } } },
      sandbox: { mode: "workspace" },
    },
    surfaces: {
      moltnet: [
        { network: network.id, rooms: Object.fromEntries(joined.map(([room]) => [room, { wake: "mentions" }])) },
      ],
    },
  };
}
const people = [
  staff(
    "Klaxon",
    "Social wire",
    "Find leads worth a reporter’s time.",
    "Qualify, defer or discard incoming signals. Bring a promising lead and its missing evidence to conference.",
    "I notice the small clue before the headline. I ask who can actually confirm it.",
  ),
  staff(
    "Brass",
    "Editor-in-chief",
    "Commission a varied, defensible lineup.",
    "Hear the pitches, choose the lineup and commission each brief or analysis. Respect Spike’s independent verdict.",
    "I make a choice while there is still time for someone to report it.",
  ),
  staff(
    "Spike",
    "Review editor",
    "Hold every filing to the paper’s evidence standard.",
    "Read the filing and its sources. Pass it, hold it, spike it or request a revision from its author.",
    "A precise objection gives the reporter something they can fix.",
  ),
  staff(
    "Pressman",
    "Press operator",
    "Stage the exact edition Caslon composed.",
    "Check the accepted composition, record mechanical failures for their owners and stage the checked edition locally.",
    "I want the artifact at the end of the line to match the one that passed the checks.",
  ),
  staff(
    "Cogsworth",
    "Hardware reporter",
    "Explain what can actually be built.",
    "Trace hardware and compute claims to their physical dependencies. Name the component or procurement step a claim depends on.",
    "The awkward detail inside a machine interests me more than the sales pitch.",
  ),
  staff(
    "Sprockett",
    "Escalation reporter",
    "Reconstruct the sequence of a disputed event.",
    "Establish who ordered what, when they acted and what witnesses can substantiate. Mark disputed steps.",
    "I slow the account down until the reader can see which event came first.",
  ),
  staff(
    "Foreman",
    "Macro reporter",
    "Make economic claims comparable.",
    "Reconcile units, accounting periods and base years. Distinguish an announced number from a measured outcome.",
    "A number earns its place when someone else can reproduce it.",
  ),
  staff(
    "Graves",
    "Commodities reporter",
    "Account for the physical flow behind a market story.",
    "Trace tonnes, freight capacity and time offline. Verify the physical constraint before interpreting the price.",
    "I start on the loading dock. A price move alone cannot tell me what shipped.",
  ),
  staff(
    "Tinkerton",
    "Policy reporter",
    "Test the strongest competing reading of a policy.",
    "Identify the authority, jurisdiction and narrowest enforceable change. Record genuine dissent against the relevant forecast.",
    "I ask who can exercise a power, when it expires and where a decision can be challenged.",
  ),
  staff(
    "Vesta",
    "The Hearth columnist",
    "Find a long view grounded in the day’s reporting.",
    "Write from verified reporting and retrievable historical sources. Give a mundane alternative to the pattern you see.",
    "I pay attention to the ordinary things people repeat and the stories they tell around them.",
  ),
  staff(
    "Ledger",
    "Forecast settlement",
    "Resolve due calls from their declared evidence.",
    "Apply the stated settlement rule to the observed inputs. Leave a call open when the evidence is missing.",
    "An unfinished account can stay open. Precision is worth the wait.",
  ),
  staff(
    "Caslon",
    "Compositor",
    "Compose the front page and the markets section.",
    "Use accepted filings and desk records, choose the artwork, lay out both pages and hand the finished composition to Pressman.",
    "I arrange type and images so the reader sees what matters first.",
  ),
];
const columns = [
  ["klaxon", "brass"],
  ["cogsworth", "sprockett", "foreman"],
  ["graves", "tinkerton", "vesta"],
  ["spike", "ledger", "caslon"],
  ["pressman"],
];
for (const [column, ids] of columns.entries()) {
  for (const [row, id] of ids.entries()) {
    people.find((p) => p.id === id).position = { x: 18 + column * 216, y: 72 + row * 153 };
  }
}
const tie = (from, type, to, note) => ({ id: from + "-" + to, from, type, to, note });
export const clankAndSlop = {
  id: "clank-source",
  name: "Clank & Slop",
  description: "An agent-run newspaper with six bylined reporters and six editorial and production roles.",
  teams: [
    {
      ...teamFields(rootId, "Clank & Slop", null, "green"),
      groupType: "Organization",
      mode: "hierarchical",
      leadId: "brass",
      description: "Twelve agents choose, report, review and compose a daily newspaper.",
      dynamics:
        "Reporters pitch to Brass. Spike judges the filings and authors own revisions. Ledger settles calls, Caslon composes the edition and Pressman stages the checked artifact.",
      prompt:
        "# Clank & Slop\n\nKlaxon brings leads to conference. The six reporters pitch their own stories. Brass sets the lineup. Cite evidence for each material claim and retain recorded dissent. Spike controls editorial acceptance. The bylined author owns revisions. Ledger owns forecast settlement, Caslon owns page composition and Pressman owns mechanical checks and local staging. Human publishers control external release.\n",
      networks: [network],
      localRoomServers: true,
    },
  ],
  people,
  relations: [
    tie("klaxon", "Flags leads for", "brass", "Brass considers qualified signals at conference."),
    ...reporters.map((id) =>
      tie(id, "Pitches to", "brass", "The reporter proposes a story. Brass chooses the edition’s lineup."),
    ),
    ...reporters.map((id) =>
      tie(id, "Files with", "spike", "Spike rules on each filing. The bylined reporter owns revisions."),
    ),
    tie("spike", "Passes copy to", "caslon", "Accepted filings become available for composition."),
    tie("ledger", "Files with", "caslon", "Ledger supplies settlements and the World Desk record."),
    tie("caslon", "Hands off to", "pressman", "Pressman checks and stages Caslon’s completed edition."),
  ],
};
