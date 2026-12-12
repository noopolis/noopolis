// The tour film's family messages, written on Qwen2.5 0.5B Instruct, which WebLLM runs on the GPU in the browser's
// model worker (local-models.ts): no key, no hosted model. The film warms it when it starts; it downloads and loads
// in that worker while the film plays, and the film uses it only once it is ready. Without WebGPU, or when it fails
// to load or to answer in time, there is no reply, and the film keeps the authored line of the same facts.
import { chatLocal, gpuSupport, installModel, type LocalModel } from "./local-models.ts";
import type { TourAsk } from "./tour-storyteller.ts";

/** The model's WebLLM name, without its quantization. */
export const FAMILY_MODEL = "Qwen2.5-0.5B-Instruct";
// A message that has not come by then is not waited for.
const WAIT_MS = 12000;

export interface FamilyWriter {
  warm(): void;
  loading(): boolean;
  ready(): boolean;
  tell(ask: TourAsk, signal: AbortSignal): Promise<string | null>;
}

/** A writer over a model loader; `familyWriter` is the page's own. */
export function createFamilyWriter(gpu: typeof gpuSupport = gpuSupport, install: typeof installModel = installModel,
  chat: typeof chatLocal = chatLocal): FamilyWriter {
  let model: LocalModel | null = null, state: "idle" | "loading" | "ready" | "failed" = "idle";
  return {
    warm() {
      if (state !== "idle") return;
      state = "loading";
      void (async () => {
        try {
          const support = await gpu();
          if (!support.webgpu) { state = "failed"; return; }
          const chosen: LocalModel = { engine: "webllm", model: FAMILY_MODEL + (support.f16 ? "-q4f16_1-MLC" : "-q4f32_1-MLC"), kind: "chat" };
          await install(chosen, () => {});
          model = chosen;
          state = "ready";
        } catch {
          state = "failed";
        }
      })();
    },
    loading: () => state === "loading",
    ready: () => state === "ready",
    async tell(ask, signal) {
      if (!model || signal.aborted) return null;
      const messages = [{ role: "system" as const, content: ask.system },
        ...ask.turns.map((content, i) => ({ role: i % 2 ? "assistant" as const : "user" as const, content }))];
      const late = new Promise<null>(done => { const t = setTimeout(() => done(null), WAIT_MS); signal.addEventListener("abort", () => { clearTimeout(t); done(null); }, { once: true }); });
      try {
        const reply = await Promise.race([chat(model, messages, ask.maxTokens), late]);
        return typeof reply === "string" && reply.trim() && !signal.aborted ? reply : null;
      } catch {
        return null;
      }
    },
  };
}

export const familyWriter: FamilyWriter = createFamilyWriter();
