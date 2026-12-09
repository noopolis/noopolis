import { describe, expect, it } from "vitest";
import { corsHint, discoverModels, guessKind, normalizeBase, PRESETS } from "./endpoint-api.ts";
import { HOSTED, hostedModels, testKey } from "./hosted-catalog.ts";
import { quantizations, searchHub, sizeText } from "./hub-api.ts";

const answer = (body: unknown, status = 200) => (async () => Response.json(body, { status })) as typeof fetch;
const offline = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;

describe("Hugging Face Hub", () => {
  it("searches Transformers.js models by task", async () => {
    let asked = "";
    const send = (async (url: string | URL | Request) => { asked = String(url); return Response.json([{ id: "onnx-community/Qwen2.5-0.5B-Instruct", downloads: 5, likes: 2 }, {}]); }) as typeof fetch;
    expect(await searchHub("qwen", "chat", send)).toEqual([{ id: "onnx-community/Qwen2.5-0.5B-Instruct", downloads: 5, likes: 2 }]);
    const params = new URL(asked).searchParams;
    expect([params.get("filter"), params.get("pipeline_tag"), params.get("search")]).toEqual(["transformers.js", "text-generation", "qwen"]);
    await searchHub("", "embedding", send);
    expect(new URL(asked).searchParams.get("pipeline_tag")).toBe("feature-extraction");
  });

  it("lists a repo's quantizations with their sizes, smallest-good first", () => {
    const files = [
      { path: "onnx/model.onnx", size: 315 }, { path: "onnx/model.onnx_data", size: 2090 }, { path: "onnx/model_q4f16.onnx", size: 570 },
      { path: "onnx/model_quantized.onnx", size: 618 }, { path: "onnx/model_q4.onnx", size: 919 }, { path: "onnx/embed_tokens.onnx", size: 9 },
    ];
    expect(quantizations(files)).toEqual([{ dtype: "q4f16", bytes: 570 }, { dtype: "q4", bytes: 919 }, { dtype: "q8", bytes: 618 }, { dtype: "fp32", bytes: 2405 }]);
    expect(quantizations([{ path: "onnx/decoder_model_merged_q4.onnx", size: 3 }])).toEqual([{ dtype: "q4", bytes: 3 }]);
    expect(sizeText(483_000_000)).toBe("483 MB");
    expect(sizeText(1_230_000_000)).toBe("1.2 GB");
  });
});

describe("OpenAI-compatible endpoints", () => {
  it("lists models from /models and tells embeddings apart", async () => {
    const result = await discoverModels("http://localhost:11434/v1/", "", answer({ data: [{ id: "llama3.2:1b" }, { id: "nomic-embed-text" }] }));
    expect(result).toEqual({ ok: true, models: [{ id: "llama3.2:1b", kind: "chat" }, { id: "nomic-embed-text", kind: "embedding" }] });
    expect(guessKind("bge-small-en")).toBe("embedding");
    expect(normalizeBase("http://h:1/v1/models")).toBe("http://h:1/v1");
  });

  it("explains CORS when the page cannot reach the server, and a refused key apart", async () => {
    expect(await discoverModels("http://localhost:11434/v1", "", offline)).toMatchObject({ ok: false, cors: true });
    expect(await discoverModels("http://localhost:8000/v1", "", answer({}, 401))).toMatchObject({ ok: false, cors: false, reason: "The endpoint answered 401: it needs a key." });
    expect(await discoverModels("not a url", "", offline)).toMatchObject({ ok: false, cors: false });
    expect(corsHint(PRESETS[0], "https://noopolis.org")).toBe("Start Ollama with this page allowed: OLLAMA_ORIGINS=\"https://noopolis.org\" ollama serve");
    expect(corsHint(PRESETS[0], "null")).toContain("OLLAMA_ORIGINS=\"*\"");
    expect(corsHint(PRESETS[0], "file://")).toContain("OLLAMA_ORIGINS=\"*\"");
  });
});

describe("hosted providers", () => {
  it("offers Daimon's catalog models and tests a key without returning it", async () => {
    const anthropic = HOSTED.find((provider) => provider.id === "anthropic");
    if (!anthropic) throw Error("no anthropic");
    expect(hostedModels(anthropic, "chat")).toContain("claude-haiku-4-5");
    expect(HOSTED.every((provider) => hostedModels(provider, "chat").length > 0)).toBe(true);
    expect(anthropic.test("k").headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(await testKey(anthropic, "sk-secret", answer({}))).toEqual({ ok: true });
    const refused = await testKey(anthropic, "sk-secret", answer({}, 401));
    expect(refused).toMatchObject({ ok: false });
    expect(JSON.stringify(refused)).not.toContain("sk-secret");
    expect(await testKey(anthropic, "sk-secret", offline)).toMatchObject({ ok: false, reason: expect.stringContaining("api.anthropic.com") as string });
  });
});
