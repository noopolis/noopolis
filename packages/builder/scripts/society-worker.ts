// The worker side of a profile run: start and stop the society, and answer the profile panel.
import type { AgentMindSpec, MindPlace } from "./society-bodies.ts";
import { addMemory, editMemory, listMemories } from "./society-memory.ts";
import { startSociety, type WorldObservation } from "./society-mind.ts";
import { societyModule, type SocietyModule } from "./society-payload.ts";

export type SocietyRequest =
  | { type: "society"; agents: AgentMindSpec[]; places: MindPlace[]; key: string; model: string; wait: boolean; seed: string; beatMs: number }
  | { type: "society-stop" }
  | { type: "society-world"; observation: WorldObservation }
  | { type: "ask"; id: number; op: "history" | "memories"; agent: string }
  | { type: "ask"; id: number; op: "edit-memory"; agent: string; memoryId: string; text: string }
  | { type: "ask"; id: number; op: "add-memory"; agent: string; text: string };

let mind: Promise<SocietyModule> | undefined;
const loadSociety = (): Promise<SocietyModule> => {
  mind ??= import("./mind-payload-browser.ts").then(async (mod) => societyModule(await mod.loadMindModule()));
  return mind;
};
let society: Awaited<ReturnType<typeof startSociety>> | null = null;

const isRequest = (data: unknown): data is SocietyRequest =>
  !!data && typeof data === "object" && "type" in data && (data.type === "society" || data.type === "society-stop" || data.type === "society-world" || data.type === "ask");

async function answer(request: Extract<SocietyRequest, { type: "ask" }>): Promise<unknown> {
  const loaded = await loadSociety();
  switch (request.op) {
    case "history": return society ? society.history(request.agent) : { messages: [], contacts: [] };
    case "memories": return listMemories(loaded, request.agent);
    case "edit-memory": return editMemory(loaded, request.agent, request.memoryId, request.text);
    case "add-memory": return addMemory(loaded, request.agent, request.text);
  }
}

/** Handles a society message and returns true, or returns false for the older scripted runs. */
export function handleSociety(data: unknown, post: (message: object) => void): boolean {
  if (!isRequest(data)) return false;
  if (data.type === "society-world") {
    society?.observe(data.observation);
    return true;
  }
  if (data.type === "society-stop") {
    society?.stop();
    society = null;
    return true;
  }
  if (data.type === "society") {
    society?.stop();
    const key = data.key;
    void loadSociety()
      .then((loaded) => startSociety(loaded, { ...data, post }))
      .then((started) => { society = started; })
      .catch((error: unknown) => {
        const text = error instanceof Error ? error.message : String(error);
        post({ kind: "state", phase: "idle", holding: false, note: key ? text.split(key).join("[redacted]") : text });
      });
    return true;
  }
  void answer(data).then(
    (value) => post({ kind: "reply", id: data.id, ok: true, value: value ?? null }),
    (error: unknown) => post({ kind: "reply", id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
  return true;
}
