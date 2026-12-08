// Browser minds, bundled from the pushed Daimon, Moltnet and Spawnfile commits.
// Rebuild: node scripts/build-mind-payload.ts <session> <harness> <moltnet> <spawnfile> [tools]
import { gunzipSync } from "node:zlib";
import payload from "./mind-payload.json" with { type: "json" };

export interface MindSource { name: string; ref: string; commit: string | null }

export interface MindModule {
  SessionPiBrowserSession: new (options: object) => { prompt: (text: string) => Promise<void> };
  HarnessPiBrowserSession: new (options: object) => { prompt: (text: string) => Promise<void> };
  createPiBrowserMind: (selection: { provider: string; model: string }, options: object) => (input: object) => Promise<{ session: { inner?: { constructor: { name: string } } } }>;
  RunBudget: new (limits?: object) => { beginTurn: () => void; snapshot: () => unknown };
  resolveBrowserModel: (selection: { provider: string; model: string }) => Promise<unknown>;
  memoryTransport: (options: object) => {
    send: (body: object, call: object) => Promise<unknown>;
    roomMessages: (id: string, page: object, call: object) => Promise<{ messages: { parts: { text?: string }[] }[] }>;
  };
  createBrowserOrganization: (files: object, options: object) => {
    step: (tick: number) => { actions: unknown[]; messages: unknown[]; wakes: { decision_id: string }[] };
    resolve: (id: string, actions: unknown[], tick: number) => { actions: unknown[]; messages: unknown[] };
  };
  pilotFiles: (decisions: unknown[]) => Record<string, string>;
  roomTools: (transport: object, token: string, agentId: string) => { name: string; execute: (id: string, params: object) => Promise<{ details: { messages?: { parts: { text?: string }[] }[] } }> }[];
  createBrowserMoltnetTools?: (options: object) => { name: string; execute: (id: string, params: object) => Promise<{ details: { messages?: { parts: { text?: string }[] }[] } }> }[];
  memoryToolReceiptStore?: () => unknown;
  browserHash?: { sha256Hex: (text: string) => string };
  registerFauxProvider: () => { getModel: () => unknown };
  createAssistantMessageEventStream: () => { push: (event: unknown) => void; end: (message: unknown) => void };
  fauxAssistantMessage: (content: unknown) => unknown;
  streamSimple: unknown;
}

export const mindProvenance = (): MindSource[] => payload.provenance;

let loaded: Promise<MindModule> | undefined;

export const loadMindModule = (): Promise<MindModule> => {
  loaded ??= import("data:text/javascript;base64," + Buffer.from(gunzipSync(Buffer.from(payload.gzip, "base64"))).toString("base64")) as Promise<MindModule>;
  return loaded;
};
