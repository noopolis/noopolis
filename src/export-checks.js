import { gunzipSync, strFromU8 } from "fflate";
import payload from "./project-check-payload.json" with { type: "json" };

export function projectChecks(hasToolFilter) {
  const compressed = Uint8Array.from(atob(payload.support), (character) => character.charCodeAt(0));
  return {
    "checks/project.test.mjs": payload.suite,
    "checks/native.mjs": payload.native,
    "checks/wiring-support.cjs": strFromU8(gunzipSync(compressed)),
    ...(hasToolFilter ? { "checks/tool-probe.mjs": payload.probe } : {}),
    "CHECKS.md": [
      "# Check this project", "",
      "Extract the ZIP, open a terminal in its root folder and use Node.js 22 or later.", "",
      "```sh", "node --test checks/project.test.mjs", "```", "",
      "The checks read this project's Spawnfiles, Simfiles and Moltnet declarations and compare them with the design in noopolis.json. Shared memberships, tool grants, local room links and world grants are checked offline. An assertion names the broken connection and the command exits with an error.", "",
      ...(hasToolFilter ? ["The MCP check uses the system tar command to read the packaged tool filter. A local stand-in receives its calls. Each distinct permission set must list and forward every enabled tool and reject disabled tools before they reach the stand-in.", ""] : []),
      "To also run the installed Spawnfile and Simfile tools, use the following command. It validates the organization, compiles each linked Spawnfile into a temporary folder and gives its report to Simfile to check world rules against the actual cast and rooms. A standalone organization without a world needs only Spawnfile. This check starts no agents.", "",
      "```sh", "node checks/project.test.mjs --native", "```", "",
      "You can set SPAWNFILE_BIN and SIMFILE_BIN to absolute CLI paths. A scripted organization spanning several compile units validates each unit.", "",
      "## Run evidence", "",
      "Proving message delivery, arrival at a workstation or an effect in a real tool requires a run recording with those events. A spoken line in a rehearsal supplies evidence of speech only.", "",
    ].join("\n"),
  };
}

export function newsroomChecks() {
  return {
    "checks/newsroom/Simfile": payload.newsroomWorld,
    "checks/newsroom.mjs": payload.newsroomCheck,
    "checks/newsroom-delivery.mjs": payload.newsroomDelivery,
  };
}
