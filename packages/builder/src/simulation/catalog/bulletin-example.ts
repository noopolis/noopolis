import { parse, stringify } from "yaml";
import { setAgentMind, type Network, type Person, type ProjectFiles, type Society } from "@noopolis/model";
import { designFiles, newsroomChecks } from "../export/index.ts";
import { registryWorld } from "./presets.ts";

// A Moltnet follow: the receiving server mirrors these rooms of a remote network.
export interface Follow {
  id: string;
  remote_base_url?: string;
  remote_network_id?: string;
  rooms?: string[];
  visibility?: string;
}
// The bus-stop board's Simfile, as far as the Bulletin page reads it.
export interface BoardWorld {
  world: { id: string };
  actors: Record<string, { policy?: string; entity?: string; access?: string; senses?: string[]; affordances?: string[] }>;
  [field: string]: unknown;
}

// The registry's Times Square newsroom is authored data; a missing part is a broken registry.
function present<T>(value: T | null | undefined, what: string): T {
  if (value === undefined || value === null) throw Error("The Times Square newsroom has no " + what + ".");
  return value;
}
const isFollow = (value: unknown): value is Follow =>
  typeof value === "object" && value !== null && "id" in value && typeof value.id === "string";

// The Times Square society (packages/registry/societies/new-york-times-square) and the parts the
// Bulletin page explains: the newsroom's public room, its follower and the bus-stop board.
export interface BulletinExample {
  society: Society;
  origin: Network;
  room: NonNullable<Network["rooms"]>[number];
  producer: Person;
  follow: Follow;
  mirror: string;
  board: BoardWorld;
  reader: Person;
}

// Built on first use, not as the page loads: it generates the whole Times Square world.
let built: BulletinExample | undefined;
export function bulletinExample(): BulletinExample {
  if (built) return built;
  const society = registryWorld("society/new-york-times-square");
  const origin = present(society.teams.find((t) => t.id === "news-desk")?.networks?.[0], "news desk network");
  const room = present(origin.rooms?.[0], "bulletin room");
  const producer = present(society.people.find((p) => p.id === room.members?.[0]), "producer");
  const follow = present(society.follows?.find(isFollow), "follow");
  const board: BoardWorld = parse(present(society.worldFiles?.["board/Simfile"], "board/Simfile"));
  const reader = present(society.people.find((p) => Object.hasOwn(board.actors, p.id)), "reader");
  return built = { society, origin, room, producer, follow, mirror: follow.id + "." + room.id, board, reader };
}
export const yamlText = (value: unknown): string => stringify(value, { lineWidth: 0 });

export function bulletinFiles(): ProjectFiles {
  const { producer, reader } = bulletinExample();
  const design = registryWorld("society/new-york-times-square");
  // The example deploys the two agents it explains, the bulletin's producer and the board's reader, as LLM agents;
  // the rest of Times Square stays mechanical.
  for (const person of design.people) if (person.id === producer.id || person.id === reader.id) setAgentMind(person, { body: "llm" });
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
