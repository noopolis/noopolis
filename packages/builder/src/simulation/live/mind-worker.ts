// One worker for the whole society. The key lives here and never appears in a reply.
import { promptDigest, type MindProvenance } from "./mind-provenance.ts";
import type { MindAction, MindWake } from "./mind-barrier.ts";

export interface MindCompletion {
  actions: MindAction[];
  prompt: string;
  tokens: { input: number; output: number };
  tool_calls: string[];
}

export interface SocietyMind {
  setKey(key: string): void;
  wake(wake: MindWake, inbox: readonly { from: string; text: string }[]): Promise<{ actions: MindAction[]; provenance: MindProvenance }>;
  /** Replies and errors, with the key removed. */
  transcript(): string;
}

/**
 * Hosts every agent of one society. `complete` is the model stream.
 * A live run passes a stream that calls `@noopolis/daimon/browser`. Tests pass a fake.
 * The key is an argument to `complete` and is stripped from anything this function returns.
 */
export function createSocietyMind(options: {
  model: string;
  complete: (wake: MindWake, inbox: readonly { from: string; text: string }[], key: string) => MindCompletion | Promise<MindCompletion>;
}): SocietyMind {
  let key = "";
  const notes: string[] = [];
  const scrub = (text: string): string => (key ? text.split(key).join("[redacted]") : text);

  return {
    setKey(next: string) { key = next; },
    async wake(wake, inbox) {
      if (!key) throw Error("Add a model key in the run panel.");
      let completion: MindCompletion;
      try {
        completion = await options.complete(wake, inbox, key);
      } catch (error) {
        const message = scrub(error instanceof Error ? error.message : String(error));
        notes.push(message);
        throw Error(message);
      }
      const provenance: MindProvenance = {
        decision_id: wake.decision_id,
        agent: wake.agent,
        model: options.model,
        tokens: completion.tokens,
        prompt_digest: await promptDigest(completion.prompt),
        tool_calls: completion.tool_calls,
      };
      notes.push(scrub(JSON.stringify({ decision_id: wake.decision_id, provenance })));
      return { actions: completion.actions, provenance };
    },
    transcript() { return notes.join("\n"); },
  };
}
