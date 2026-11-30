import { parse, stringify } from "yaml";
import { designFiles, newsroomChecks } from "../simulation/export/index.ts";
import { registryWorld } from "./presets.js";

// The evening edition society (packages/registry/societies/evening-edition) and the parts the
// Bulletin page explains: the newsroom's public room, its follower and the bus-stop board.
export const bulletinSociety = registryWorld("society/evening-edition");
export const origin = bulletinSociety.teams.find((t) => t.id === "news-desk").networks[0];
export const room = origin.rooms[0];
export const producer = bulletinSociety.people.find((p) => p.id === room.members[0]);
export const follow = bulletinSociety.follows[0];
export const mirror = follow.id + "." + room.id;
export const board = parse(bulletinSociety.worldFiles["board/Simfile"]);
export const reader = bulletinSociety.people.find((p) => Object.hasOwn(board.world.grants, p.id));
export const yamlText = (value) => stringify(value, { lineWidth: 0 });

export function bulletinFiles() {
  const design = registryWorld("society/evening-edition");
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
