// The tour film's family messages, written on Qwen2.5 0.5B Instruct, which WebLLM runs on the GPU in the browser's
// model worker (local-models.ts): no key, no hosted model. The film warms it when it starts, which only downloads the
// model into the browser's cache: no GPU work, so the world draws on undisturbed. Setting it up on the GPU holds the
// world's frames back for a second or more, so it happens only when the film asks, behind a dark veil. Until then,
// without WebGPU, or when it fails to load or to answer in time, there is no reply, and the film keeps the authored
// line of the same facts. Every call shows in the events console beside the storyteller's (tour-storyteller.ts).
import { chatLocalUsed, fetchModel, gpuSupport, installModel, type LocalModel, type LocalSaid } from "./local-models.ts";
import { recordTourCall, type TourAsk } from "./tour-storyteller.ts";

/** The model's WebLLM name, without its quantization. */
export const FAMILY_MODEL = "Qwen2.5-0.5B-Instruct";
// A message that has not come by then is not waited for.
const WAIT_MS = 12000;

export interface FamilyWriter {
  /** Checks for WebGPU and downloads the model, without setting it up. */
  warm(): void;
  /** Downloading or setting up. */
  loading(): boolean;
  /** Downloaded and waiting to be set up. */
  fetched(): boolean;
  /** Sets the downloaded model up on the GPU, which holds frames back: call it only while nothing moves on screen.
   *  True once it is ready. */
  setUp(): Promise<boolean>;
  ready(): boolean;
  tell(ask: TourAsk, signal: AbortSignal): Promise<string | null>;
}

export interface WriterDeps {
  gpu: typeof gpuSupport;
  fetch: (model: LocalModel) => Promise<unknown>;
  install: (model: LocalModel) => Promise<unknown>;
  chat: (model: LocalModel, messages: readonly { role: "system" | "user" | "assistant"; content: string }[], maxTokens: number) => Promise<LocalSaid>;
  record: typeof recordTourCall;
}

const PAGE: WriterDeps = { gpu: gpuSupport, fetch: model => fetchModel(model), install: model => installModel(model, () => {}), chat: chatLocalUsed, record: recordTourCall };

/** A writer over a model loader; `familyWriter` is the page's own. */
export function createFamilyWriter(deps: Partial<WriterDeps> = {}): FamilyWriter {
  const { gpu, fetch, install, chat, record } = { ...PAGE, ...deps };
  let model: LocalModel | null = null, settingUp: Promise<boolean> | null = null;
  let state: "idle" | "fetching" | "fetched" | "setting" | "ready" | "failed" = "idle";
  return {
    warm() {
      if (state !== "idle") return;
      state = "fetching";
      void (async () => {
        try {
          const support = await gpu();
          if (!support.webgpu) { state = "failed"; return; }
          const chosen: LocalModel = { engine: "webllm", model: FAMILY_MODEL + (support.f16 ? "-q4f16_1-MLC" : "-q4f32_1-MLC"), kind: "chat" };
          await fetch(chosen);
          model = chosen;
          state = "fetched";
        } catch {
          state = "failed";
        }
      })();
    },
    loading: () => state === "fetching" || state === "setting",
    fetched: () => state === "fetched",
    setUp() {
      if (state === "ready") return Promise.resolve(true);
      if (settingUp) return settingUp;
      if (state !== "fetched" || !model) return Promise.resolve(false);
      state = "setting";
      settingUp = install(model).then(() => { state = "ready"; return true; }, () => { state = "failed"; return false; });
      return settingUp;
    },
    ready: () => state === "ready",
    async tell(ask, signal) {
      if (!model || state !== "ready" || signal.aborted) return null;
      const messages = [{ role: "system" as const, content: ask.system },
        ...ask.turns.map((content, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content }))];
      const late = new Promise<null>(done => { const t = setTimeout(() => done(null), WAIT_MS); signal.addEventListener("abort", () => { clearTimeout(t); done(null); }, { once: true }); });
      const started = performance.now(), at = new Date().toISOString();
      let said: LocalSaid | null = null, error = "";
      try {
        said = await Promise.race([chat(model, messages, ask.maxTokens), late]);
        if (!said && !signal.aborted) error = "No reply within " + WAIT_MS / 1000 + " s.";
      } catch (failed) {
        error = failed instanceof Error ? failed.message : String(failed);
      }
      record({ at, purpose: "family", source: "browser", provider: "webllm", model: model.model, ms: Math.round(performance.now() - started),
        stop: error ? "error" : signal.aborted ? "cancelled" : "stop", ...(error && { error }), system: ask.system, messages: messages.slice(1),
        reply: said?.text ?? "", ...(said?.tokens && { tokens: said.tokens }) });
      return said?.text.trim() && !signal.aborted ? said.text : null;
    },
  };
}

export const familyWriter: FamilyWriter = createFamilyWriter();
