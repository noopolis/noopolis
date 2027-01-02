import assert from "node:assert/strict";
import { test } from "vitest";
import { compileBrowserSession, filterTar, setAgentMind } from "@noopolis/model";
import { liveSessionFiles, sessionInput } from "../live/index.ts";
import { amsterdamAssembly } from "../cities/index.ts";

// A browser compiles a session before the files an export copies are there. The session must be the same one.
test("a session does not depend on the files an export copies", () => {
  const project = amsterdamAssembly(1), person = project.people[0]!;
  setAgentMind(person, { body: "llm" });
  person.runtime = "openclaw";
  person.tools = [{ name: "notes", transport: "streamable_http", url: "https://example.test/mcp", tools: ["read"] }];
  const files = compileBrowserSession(project, liveSessionFiles);
  const copied = Object.keys(files).filter((path) => path === filterTar || (path.startsWith("composed/") && path !== "composed/run-meta.json"));
  assert.ok(copied.includes(filterTar), "the project needs the tool filter");
  const without = Object.fromEntries(Object.entries(files).filter(([path]) => !copied.includes(path)));
  assert.deepEqual(sessionInput(without), sessionInput(files));
});
