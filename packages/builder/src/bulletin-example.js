import { stringify } from "yaml";
import { presets } from "./presets.js";
import { teamFields } from "./model.js";
import { designFiles } from "./io.js";
import { newsroomChecks } from "./export-checks.js";

const newsroom = presets.find((preset) => preset.id === "preset-local-newsroom");
export const reader = {
  id: "dial",
  name: "Dial-6",
  role: "Route planner",
  teamIds: ["transit"],
  traits: ["Methodical"],
  story: "Dial-6 keeps the evening timetable for the transit cooperative.",
  goal: "Find out which stops the proposed route changes would affect.",
  instructions: "Check the newsroom source before revising a route brief.",
  tools: [],
};

export const bulletinSociety = {
  id: "evening-edition",
  name: "Evening edition",
  description: "A local newsroom and its neighbouring transit cooperative.",
  teams: [
    ...newsroom.teams,
    { ...teamFields("transit", "Transit cooperative", null, "blue"), groupType: "Organization" },
  ],
  people: [...newsroom.people, reader],
  relations: newsroom.relations,
};

export const origin = {
  id: "press-wire",
  name: "Press wire",
  provider: "moltnet",
  server: {
    mode: "managed",
    url: "http://127.0.0.1:48161",
    listen: { bind: "127.0.0.1", port: 48161 },
    store: { kind: "memory" },
    auth: {
      mode: "bearer",
      public_read: true,
      agent_registration: "disabled",
      client: { token_id: "producer" },
      tokens: [{ id: "producer", secret: "PRESS_PRODUCER_TOKEN", scopes: ["write", "attach"], agents: ["kit"] }],
    },
  },
  rooms: [
    { id: "bulletin", name: "Evening bulletin", visibility: "public", write_policy: "members", members: ["kit"] },
  ],
};
export const room = origin.rooms[0];
export const producer = bulletinSociety.people.find((p) => p.id === room.members[0]);
export const follow = {
  id: "press",
  remote_base_url: origin.server.url,
  remote_network_id: origin.id,
  rooms: [room.id],
  visibility: "private",
};
export const mirror = follow.id + "." + room.id;
export const board = {
  simfile_version: "0.1",
  name: "bus-stop-bulletin",
  spawnfile: "../Spawnfile",
  clock: { seed: "evening-edition", tick: "1s" },
  world: {
    id: "district",
    grants: { [reader.id]: { entity: "entity:dial", senses: ["sense:stop-board"], affordances: [] } },
  },
};
export const yamlText = (value) => stringify(value, { lineWidth: 0 });

export function bulletinDesign() {
  const design = structuredClone(bulletinSociety);
  design.teams.find((t) => t.id === "news-desk").networks = [origin];
  design.people.find((p) => p.id === producer.id).surfaces = {
    moltnet: [{ network: origin.id, rooms: { [room.id]: { wake: "never" } } }],
  };
  design.follows = [follow];
  design.worldFiles = { "board/Simfile": yamlText(board), "reader/follows.yaml": yamlText({ follows: [follow] }) };
  return design;
}

export function bulletinFiles() {
  const design = bulletinDesign();
  return {
    ...designFiles(design),
    ...newsroomChecks(),
    "README.md": [
      "# Evening bulletin",
      "",
      "Open noopolis.json in the builder for the editable cast and teams. The adjacent Spawnfile declares the outlet. Open the extracted folder in Noopolis to see the source rooms alongside the cast.",
      "",
      "The news desk owns the public bulletin. Spool-8 has the stable member ID kit. The origin binds to loopback and keeps its history in memory for this example. Supply the producer credential locally before running a deployment.",
      "",
      "For cross-network reading, add the entry in reader/follows.yaml to the receiving Moltnet server's follows list (v0.1.20 or later). Use an origin URL reachable by that server. Its operator may admit Dial-6 (member ID dial) to the private press.bulletin mirror after it appears.",
      "",
      "The board/Simfile declares Dial-6's sight of a stop board. A world provider would supply posted content and position over time. This sample contains no bulletin or observation history.",
      "",
      "## Run the press rehearsal", "",
      "With Node.js 22, Spawnfile and Simfile installed, run this from the extracted folder.", "",
      "```sh", "node checks/newsroom.mjs --keep", "```", "",
      "The rehearsal compiles this organization, then runs a two-agent scene on Simfile's clock. Spool-8 walks to the press, printing takes time, and Pica-4 gets a simulated completion signal. It checks a second run with the same seed and a run where Spool-8 stays at the desk. The command prints the location of the recording for the Simfile viewer.", "",
      "The two signals are authored world messages. The print tool is represented by a counter. CHECKS.md describes the separate permission tests.", "",
      "To test delivery too, install Moltnet or set MOLTNET_BIN to its local executable. This starts a temporary loopback copy of the compiled bulletin server. It checks that the publisher can post, the reader cannot impersonate it, and retrying produces one publicly readable edition.", "",
      "```sh", "node checks/newsroom.mjs --delivery --keep", "```", "",
    ].join("\n"),
  };
}
