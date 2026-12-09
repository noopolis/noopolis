import { describe, expect, it } from "vitest";
import { guidedGenerator, type GuidedPipe } from "./transformers-guided.ts";

// A toy model over a toy vocabulary: it likes the pieces in `taste` in that order, each once.
const VOCAB = ["<prompt>", "<end>", "moon", "east", "-market", "park", "\"", "par", "k\"", " hi", " there\", "];
const END = 1;
const fakePipe = (taste: string[]): GuidedPipe => {
  const score = (piece: string, used: boolean): number => (taste.includes(piece) && !used ? 100 - taste.indexOf(piece) : 0);
  const decode = (ids: readonly (number | bigint)[], options?: { skip_special_tokens?: boolean }): string =>
    ids.map((id) => VOCAB[Number(id)] ?? "").filter((piece) => !options?.skip_special_tokens || !piece.startsWith("<")).join("");
  const tokenizer = Object.assign((text: string) => ({ input_ids: { dims: [1, text.length], tolist: () => [Array.from(text, () => 0n)] } }), {
    apply_chat_template: () => "chat:",
    decode,
  });
  return {
    tokenizer,
    model: {
      generation_config: { eos_token_id: END },
      async generate(options: object) {
        const { input_ids, max_new_tokens, logits_processor } = options as { input_ids: { tolist: () => bigint[][] }; max_new_tokens: number; logits_processor: ((ids: bigint[][], logits: object) => void)[] };
        const ids = input_ids.tolist();
        const start = ids[0]?.length ?? 0;
        for (let step = 0; step < max_new_tokens; step += 1) {
          const row = Float32Array.from(VOCAB, (piece, id) => (id === END ? 10 : score(piece, !!ids[0]?.slice(start).includes(BigInt(id)))));
          for (const processor of logits_processor) processor(ids, [{ data: row }]);
          const next = row.indexOf(Math.max(...row));
          if (next === END) break;
          ids[0]?.push(BigInt(next));
        }
        return { dims: [1, ids[0]?.length ?? 0], tolist: () => ids };
      },
    },
  };
};

describe("constrained choice on Transformers.js", () => {
  it("ends on a listed option even when the model prefers something else", async () => {
    const generator = guidedGenerator(fakePipe(["moon", "east", "-market", "\""]), [{ role: "user", content: "Where?" }]);
    expect(await generator.choose("{\"place\": \"", ["park\"", "east-market\""])).toBe("east-market\"");
    expect(await guidedGenerator(fakePipe(["moon", "par", "k\""]), []).choose("", ["park\"", "east-market\""])).toBe("park\"");
  });

  it("writes free text up to its closing quote", async () => {
    expect(await guidedGenerator(fakePipe([" hi", " there\", ", "moon"]), []).write("", 8)).toBe(" hi there\", ");
  });
});
