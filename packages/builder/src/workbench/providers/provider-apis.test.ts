import { describe, expect, it } from "vitest";
import { corsHint, discoverModels, guessKind, normalizeBase, PRESETS, testChat } from "./endpoint-api.ts";
import { HOSTED, hostedModels, testKey } from "./hosted-catalog.ts";
import { quantizations, repoQuantizations, searchHub, sizeText } from "./hub-api.ts";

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

  it("distinguishes missing browser weights from an interrupted size lookup", async () => {
    expect(await repoQuantizations("example/model", answer({}, 404))).toEqual([]);
    await expect(repoQuantizations("example/model", answer({}, 503))).rejects.toThrow();
  });

  it("reads a repo's root first, so a repo without an onnx folder costs no failed request", async () => {
    const asked: string[] = [];
    const trees: Record<string, unknown> = {
      "plain/model/tree/main": [{ type: "file", path: "README.md" }],
      "onnx/model/tree/main": [{ type: "directory", path: "onnx" }],
      "onnx/model/tree/main/onnx": [{ path: "onnx/model_q4.onnx", size: 919 }],
    };
    const send = (async (url: string | URL | Request) => {
      const path = String(url).replace("https://huggingface.co/api/models/", "");
      asked.push(path);
      return path in trees ? Response.json(trees[path]) : new Response("", { status: 404 });
    }) as typeof fetch;
    expect(await repoQuantizations("plain/model", send)).toEqual([]);
    expect(await repoQuantizations("onnx/model", send)).toEqual([{ dtype: "q4", bytes: 919 }]);
    expect(asked).toEqual(["plain/model/tree/main", "onnx/model/tree/main", "onnx/model/tree/main/onnx"]);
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

  it("tests one short turn on the chosen model and masks credentials in replies and errors", async () => {
    const key = "test-credential";
    const gateway = PRESETS.find((p) => p.id === "openrouter");
    expect(gateway?.baseUrl).toBe("https://openrouter.ai/api/v1");
    const result = await testChat(gateway?.baseUrl ?? "", key, "chat-one", (url, init) => {
      expect(String(url)).toBe("https://openrouter.ai/api/v1/chat/completions");
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + key);
      expect(JSON.parse(String(init?.body))).toMatchObject({ model: "chat-one", messages: [{ role: "user", content: "Reply with Hello." }] });
      return Promise.resolve(Response.json({ choices: [{ message: { content: "Hello " + key } }] }));
    });
    expect(result).toEqual({ ok: true, message: "chat-one replied: Hello [hidden]" });
    expect(await testChat("http://server/v1", key, "chat-one", answer(key, 401))).toEqual({ ok: false, message: "The endpoint refused the key. Check your API key." });
    expect(await testChat("http://server/v1", "", "chat-one", answer({}))).toMatchObject({ ok: false });
    expect(await testChat("bad", "", "", offline)).toMatchObject({ ok: false });
  });

  it("offers a safe certificate link for HTTPS network failures in discovery and chat", async () => {
    const url = "https://gateway:8317/v1";
    for (const model of ["", "chat-one"]) {
      expect(await testChat(url, "", model, offline)).toMatchObject({ ok: false, trustOrigin: "https://gateway:8317" });
    }
    expect(await testChat("http://gateway/v1", "", "model", offline)).not.toHaveProperty("trustOrigin");
    expect(await testChat(url, "", "model", answer({}, 403))).not.toHaveProperty("trustOrigin");
    expect(await discoverModels(url, "", offline)).toHaveProperty("trustOrigin", "https://gateway:8317");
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
