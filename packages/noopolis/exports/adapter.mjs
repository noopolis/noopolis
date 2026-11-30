// @ts-check
import { readFile } from "node:fs/promises";
import { checkLines } from "./voice.mjs";

const program = new URL("./voice.mjs", import.meta.url);
const hint = { ecosystem: "node", installHint: "The compiled workspace includes the voice executable." };
const nodeTag = "22.14.0-bookworm-slim";
/** @typedef {{ role: string, content: string }} Doc */
/** @typedef {{ name: string, runtime: { options: { lines?: unknown } }, docs: Doc[] }} Agent */
const docs = new Map(Object.entries({ system: "AGENTS", soul: "SOUL", identity: "IDENTITY",
  memory: "MEMORY", heartbeat: "HEARTBEAT", "extras.tools": "TOOLS" }));

export const spawnfileAdapter = {
  apiVersion: 1,
  catalog: { ref: "v1", remote: "./harness", defaultBranch: "main",
    install: { kind: "container_image", image: "node", tag: nodeTag } },
  adapter: {
    name: "scripted-voice",
    container: {
      configFileName: "voice.json",
      instancePaths: {
        configPathTemplate: "<instance-root>/<config-file>",
        workspacePathTemplate: "<instance-root>/workspace",
      },
      standaloneBaseImage: "node:" + nodeTag,
      startCommand: ["node", "<workspace-path>/voice.mjs", "<config-path>", "--serve"],
      systemDeps: [],
    },
    install: {
      hints: { source_repo: hint, container_image: hint, npm: hint, github_release_archive: hint },
      /** @param {{ containerEnv: unknown, installRoot: string, runtimeName: string }} context */
      createRecipe({ containerEnv, installRoot, runtimeName }) {
        return { commands: [], copyCommands: [], env: containerEnv, runtimeRoot: installRoot, runtimeName };
      },
    },
    assertSupportedModelTarget() {},
    /** @param {Agent} agent */
    async compileAgent(agent) {
      const lines = checkLines(agent.runtime.options.lines);
      return {
        capabilities: [], diagnostics: [],
        files: [
          { path: "voice.json", content: JSON.stringify({ speaker: agent.name, lines }, null, 2) + "\n" },
          { path: "workspace/voice.mjs", content: await readFile(program, "utf8") },
          ...agent.docs.filter((doc) => docs.has(doc.role)).map((doc) => ({
            path: "workspace/" + docs.get(doc.role) + ".md", content: doc.content,
          })),
        ],
      };
    },
  },
};
