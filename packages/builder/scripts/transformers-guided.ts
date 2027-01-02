// Transformers.js generation held to a short list of continuations. A logits processor masks every token that would
// leave all the options (the idea behind grammar-constrained decoding in llama.cpp and XGrammar, over a list of
// strings), so a small model picks an action or a place by its own preference but can only pick a real one.
import type { TextGenerator } from "./chat-decision.ts";

export type TextMessage = { role: "system" | "user" | "assistant"; content: string };
interface Ids { dims: number[]; tolist: () => bigint[][] }
interface Tokenizer {
  (text: string, options: { add_special_tokens: boolean }): { input_ids: Ids };
  apply_chat_template: (messages: TextMessage[], options: { tokenize: false; add_generation_prompt: true; enable_thinking?: boolean }) => unknown;
  decode: (ids: readonly (number | bigint)[], options?: { skip_special_tokens?: boolean }) => string;
}
interface Model {
  config?: { vocab_size?: number };
  generation_config?: { eos_token_id?: number | number[] | null };
  generate: (options: object) => Promise<unknown>;
}
/** The parts of a text-generation pipeline this needs. */
export interface GuidedPipe { tokenizer: Tokenizer; model: Model }
type Logits = { [row: number]: { data: Float32Array } | undefined };
// For each step: the tokens allowed after the text generated so far, or "end" when only end-of-text is.
type Rule = (generated: string) => "end" | ((piece: string) => boolean);

const vocabs = new WeakMap<object, string[]>();
/** Every token's text, decoded once per tokenizer. */
function vocabOf(pipe: GuidedPipe, size: number): string[] {
  let vocab = vocabs.get(pipe.tokenizer);
  if (!vocab) {
    vocab = Array.from({ length: size }, (_, id) => { try { return pipe.tokenizer.decode([id]); } catch { return ""; } });
    vocabs.set(pipe.tokenizer, vocab);
  }
  return vocab;
}

/** A generator over one chat prompt that continues the assistant's reply after a given prefix. */
export function guidedGenerator(pipe: GuidedPipe, messages: TextMessage[]): TextGenerator {
  const prompt = String(pipe.tokenizer.apply_chat_template(messages, { tokenize: false, add_generation_prompt: true, enable_thinking: false }));
  const eos = [pipe.model.generation_config?.eos_token_id ?? []].flat();
  const text = (ids: readonly bigint[]): string => (ids.length ? pipe.tokenizer.decode(ids, { skip_special_tokens: true }) : "");
  const run = async (prefix: string, maxTokens: number, rule: Rule, penalty: number): Promise<string> => {
    const inputs = pipe.tokenizer(prompt + prefix, { add_special_tokens: false });
    const start = inputs.input_ids.dims[1] ?? 0;
    let vocab: string[] | undefined;
    const processor = (ids: bigint[][], logits: Logits): Logits => {
      const row = logits[0]?.data;
      if (!row) return logits;
      vocab ??= vocabOf(pipe, row.length);
      const allowed = rule(text((ids[0] ?? []).slice(start)));
      for (let id = 0; id < row.length; id += 1) {
        if (allowed === "end" ? !eos.includes(id) : !allowed(vocab[id] ?? "")) row[id] = -Infinity;
      }
      return logits;
    };
    const out = await pipe.model.generate({ ...inputs, max_new_tokens: maxTokens, do_sample: false, repetition_penalty: penalty, logits_processor: [processor] }) as Ids;
    return text((out.tolist()[0] ?? []).slice(start));
  };
  return {
    choose: (prefix, options) => run(prefix, Math.max(...options.map((option) => option.length)) + 1, (generated) => (options.includes(generated)
      ? "end" : (piece) => piece !== "" && options.some((option) => option.startsWith(generated + piece))), 1),
    // Free text stops at its closing quote.
    write: (prefix, maxTokens) => run(prefix, maxTokens, (generated) => (generated.includes("\"") ? "end" : () => true), 1.2),
  };
}
