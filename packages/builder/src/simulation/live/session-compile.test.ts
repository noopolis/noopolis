import { expect, test, vi } from "vitest";
import { emptySociety } from "@noopolis/model";
import { type CompilePort, type CompileReply } from "./session-compile.ts";
import { attachCompileWorker } from "./session-compile-port.ts";

// Exercise the clock handshake without building a city's population.
vi.mock("@noopolis/model", async original => ({
  ...await original<typeof import("@noopolis/model")>(),
  compileBrowserSession: (project: unknown, build: (project: unknown, files: object) => unknown) => build(project, {}),
}));
vi.mock("../../worlds/contract/index.ts", () => ({
  chooseCityData() {}, loadStreetData: async () => {}, streetLayoutParts: () => [],
}));
vi.mock("./live-design.ts", () => ({
  liveSessionFiles(_project: unknown, _files: unknown, _crowd: boolean, late: { open?: () => void }) {
    late.open = () => {};
    return {};
  },
}));
vi.mock("./live-input.ts", () => ({ sessionInput: () => ({ manifests: {}, settings: {} }) }));

test("finishing a layout cannot retire a compiler that is waiting for its clock", async () => {
  const replies: CompileReply[] = [];
  const port: CompilePort = { onmessage: null, postMessage(message) { replies.push(message); } };
  attachCompileWorker(port);
  const project = Object.assign(emptySociety("Town"), { worldFiles: { Simfile: "town" } });
  port.onmessage!({ data: { type: "compile", id: 1, project, start: { tick: 1, rate: 1, at: 0 } } });
  await vi.waitFor(() => expect(replies).toEqual([{ type: "clock", id: 1 }]));
  port.onmessage!({ data: { type: "lay-out", id: 2, project } });
  await vi.waitFor(() => expect(replies.map(r => r.type)).toEqual(["clock", "laid-out"]));
  port.onmessage!({ data: { type: "clock", id: 1, start: { from: 6 } } });
  await vi.waitFor(() => expect(replies.map(r => r.type)).toEqual(["clock", "laid-out", "compiled", "idle"]));
  expect(replies[2]).toMatchObject({ id: 1, prepared: { input: { settings: {} } } });
});
