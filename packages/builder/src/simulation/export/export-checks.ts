import { gunzipSync, strFromU8 } from "fflate";
import { checkPayload, loadCheckPayload, type CheckPayload } from "#check-payload";
import { loadExportPayload, ownChoice, type Society } from "@noopolis/model";
import { engineFiles, loadEngine, type SessionSettings } from "../live/index.ts";
import { loadStreetData } from "../../worlds/contract/index.ts";

// In Node the payload is here at once; in the browser loadExportTools(project) fetches it with the engines first.
const checks = (): CheckPayload => {
  const loaded = checkPayload();
  if (!loaded) throw Error("The export checks have not loaded yet.");
  return loaded;
};
/** Resolves once everything an export of `project` writes is here: the checks, the files it copies, the simulation engines
 *  and its city's map. Without the map a browser export would lay out the preview session without road traffic, unlike Node's. */
export async function loadExportTools(project: Society): Promise<void> {
  await Promise.all([loadExportPayload(), loadCheckPayload(), loadEngine(), loadStreetData(project),
    ownChoice(project) ? loadEngine({ steeredWalking: true }) : undefined]);
}

const inflate = (base64: string): string => strFromU8(gunzipSync(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))));

// The playback runner, engine and guide for a project with a live session.
export function liveChecks(settings: string | undefined): Record<string, string> {
  const payload = checks();
  if (!settings) return {};
  const session = JSON.parse(settings) as SessionSettings;
  const { world, ticks, capabilities } = session, engine = engineFiles(session);
  const weather = capabilities?.includes("weather");
  return {
    "preview/play.mjs": payload.liveRunner,
    "preview/verify-clearance.mjs": payload.clearanceCheck,
    "preview/engine.mjs": engine.module,
    "preview/engine-versions.json": JSON.stringify(engine.versions, null, 2) + "\n",
    "preview/LICENSES.txt": engine.licenses + (weather ? "\n@modelcontextprotocol/sdk\n" + payload.weatherLicense : ""),
    ...(weather ? {
      "preview/weather.mcp.cjs": inflate(payload.weather),
      "preview/weather-mcp.json": JSON.stringify({ mcpServers: { weather: { command: "node", args: ["preview/weather.mcp.cjs", "weather-state.json"] } } }, null, 2) + "\n",
    } : {}),
    "LIVE.md": ["# Play this world", "",
      "From this folder, Node.js 22 or later runs the same Simfile clock and Spawnfile decisions used by the Noopolis browser preview.", "",
      "```sh", "node preview/play.mjs --verify --record --acts", "```", "",
      "The command verifies two runs with the same seed, writes one observation per tick to session.jsonl and saves accepted and attempted inputs in session-acts.json. Room messages use the in-memory TypeScript transport. World signals appear separately.", "",
      "For worlds with physical bodies, verification checks spacing during travel and parking. Each rider must appear on their vehicle's passenger list. A failure identifies the body or rider and the simulation tick.", "",
      "Worlds with walking clearance also check the minimum distance between moving and stationary pedestrians at each tick.", "",
      "On lines with a terminal, vehicles must stay still for the scheduled layover and complete each lap on their return to the station.", "",
      "Street worlds also check which road sections were closed at each tick against the schedule in the Simfile.", "",
      "With the matching Simfile CLI installed, replay the recorded agent inputs against the native world.", "",
      "```sh", "simfile run ./" + world + " --local --ticks " + ticks + " --run-id noopolis-live --acts session-acts.json --out native-session", "```", "",
      "live-session.json selects the world. browser-agents.json contains the scripted and weighted choices. The package revisions are in preview/engine-versions.json.", "",
      ...(weather ? ["## Read the weather", "",
        "The weather_current tool reads one completed world tick. Run the session from the project folder and attach the stdio server using preview/weather-mcp.json with that same working directory. A recorded run saves the final reading. Paced playback updates it every tick.", "",
        "```sh", "node preview/play.mjs --pace", "```", ""] : []),
    ].join("\n"),
  };
}

export function worldOnlyChecks(): Record<string, string> {
  return {
    "checks/project.test.mjs": [
      'import test from "node:test";',
      'import { execFileSync } from "node:child_process";',
      'import { fileURLToPath } from "node:url";',
      'test("the standalone Simfile reproduces its recorded observations", () => {',
      '  execFileSync(process.execPath, [fileURLToPath(new URL("../preview/play.mjs", import.meta.url)), "--verify"]);',
      '});', "",
    ].join("\n"),
    "CHECKS.md": "# Check this world\n\nFrom the extracted folder with Node.js 22 or later, run `node --test checks/project.test.mjs`. LIVE.md describes playback and recording.\n",
  };
}

export function projectChecks(hasToolFilter: boolean): Record<string, string> {
  const payload = checks();
  return {
    "checks/project.test.mjs": payload.suite,
    "checks/native.mjs": payload.native,
    "checks/wiring-support.cjs": inflate(payload.support),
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

export function newsroomChecks(): Record<string, string> {
  const payload = checks();
  return {
    "checks/newsroom/Simfile": payload.newsroomWorld,
    "checks/newsroom.mjs": payload.newsroomCheck,
    "checks/newsroom-delivery.mjs": payload.newsroomDelivery,
  };
}
