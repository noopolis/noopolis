// Targeted comment-preserving YAML patcher for an agent's real root Spawnfile.
// Rewrites only runtime and execution.model.primary, preserving every other field, comment and folder name.
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { isMap, isNode, isScalar, isSeq, parseDocument, Scalar, YAMLMap, type Document } from "yaml";
import type { ExecutionModelAuth, ExecutionModelEndpoint, ExecutionModelTarget } from "../project/agent-execution.ts";
import type { Runtime } from "../project/schema.ts";
import { BoundaryError, ensureDirContained, inspectContained, readContained, sha256, withFolderLock } from "./fsafe.ts";
import { resolveAgentManifests } from "./import.ts";

export interface AgentSpawnfilePatch {
  runtime?: string | undefined;
  model?: ExecutionModelTarget | undefined;
}

export interface PatchedAgentSpawnfile {
  file: string;
  agentId: string;
  hash: string;
  runtime?: Runtime | undefined;
  execution?: Record<string, unknown> | undefined;
}

const RUNTIME_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const AUTH_METHODS = new Set(["api_key", "claude-code", "codex", "grok", "subscription", "none"]);

function validateModelTarget(raw: unknown): ExecutionModelTarget {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new BoundaryError("Model target must be an object.", 422);
  }
  const rec = raw as Record<string, unknown>;
  const provider = typeof rec["provider"] === "string" ? rec["provider"].trim() : "";
  const name = typeof rec["name"] === "string" ? rec["name"].trim() : "";
  if (!provider || !name || provider.length > 64 || name.length > 160) {
    throw new BoundaryError("Model provider and name are required.", 422);
  }
  let auth: ExecutionModelAuth | undefined;
  if (rec["auth"] !== undefined) {
    if (typeof rec["auth"] !== "object" || rec["auth"] === null || Array.isArray(rec["auth"])) {
      throw new BoundaryError("Model auth must be an object.", 422);
    }
    const authRec = rec["auth"] as Record<string, unknown>;
    const method = typeof authRec["method"] === "string" ? authRec["method"].trim() : "";
    if (!AUTH_METHODS.has(method)) throw new BoundaryError(`Unsupported model auth method: ${method}`, 422);
    const key = typeof authRec["key"] === "string" && authRec["key"].trim() ? authRec["key"].trim() : undefined;
    auth = key ? { method: method as ExecutionModelAuth["method"], key } : { method: method as ExecutionModelAuth["method"] };
  }
  let endpoint: ExecutionModelEndpoint | undefined;
  if (rec["endpoint"] !== undefined) {
    if (typeof rec["endpoint"] !== "object" || rec["endpoint"] === null || Array.isArray(rec["endpoint"])) {
      throw new BoundaryError("Model endpoint must be an object.", 422);
    }
    const epRec = rec["endpoint"] as Record<string, unknown>;
    const compatibility = epRec["compatibility"];
    const baseUrl = typeof epRec["base_url"] === "string" ? epRec["base_url"].trim() : "";
    if ((compatibility !== "openai" && compatibility !== "anthropic") || !baseUrl || baseUrl.length > 512) {
      throw new BoundaryError("Model endpoint requires compatibility and base_url.", 422);
    }
    endpoint = { compatibility, base_url: baseUrl };
  }
  return { provider, name, ...(auth ? { auth } : {}), ...(endpoint ? { endpoint } : {}) };
}

function setScalarPreservingComment(map: YAMLMap, key: string, value: string): void {
  const existing = map.items.find((pair) => isScalar(pair.key) && pair.key.value === key);
  if (existing) {
    const next = new Scalar(value);
    if (isNode(existing.value)) {
      if (existing.value.comment) next.comment = existing.value.comment;
      if (existing.value.commentBefore) next.commentBefore = existing.value.commentBefore;
      if ("anchor" in existing.value && typeof existing.value.anchor === "string" && existing.value.anchor) {
        next.anchor = existing.value.anchor;
      }
    }
    existing.value = next;
    return;
  }
  map.set(key, value);
}

function ensureChildMap(doc: Document, parent: YAMLMap, key: string): YAMLMap {
  const existing = parent.get(key, true);
  if (isMap(existing)) return existing;
  const created = doc.createNode({}) as YAMLMap;
  parent.set(key, created);
  return created;
}

function patchTargetMap(doc: Document, target: YAMLMap, runtime: string | undefined, model: ExecutionModelTarget | undefined): void {
  if (runtime !== undefined) {
    const currentRuntime = target.get("runtime", true);
    if (!(isMap(currentRuntime) && currentRuntime.get("name") === runtime)) {
      setScalarPreservingComment(target, "runtime", runtime);
    }
  }
  if (model !== undefined) {
    const execMap = ensureChildMap(doc, target, "execution");
    const modelMap = ensureChildMap(doc, execMap, "model");
    const primaryMap = ensureChildMap(doc, modelMap, "primary");
    setScalarPreservingComment(primaryMap, "provider", model.provider);
    setScalarPreservingComment(primaryMap, "name", model.name);
    if (model.auth) {
      const authMap = ensureChildMap(doc, primaryMap, "auth");
      setScalarPreservingComment(authMap, "method", model.auth.method);
      if (model.auth.key) setScalarPreservingComment(authMap, "key", model.auth.key);
      else authMap.delete("key");
    } else {
      primaryMap.delete("auth");
    }
    if (model.endpoint) {
      const epMap = ensureChildMap(doc, primaryMap, "endpoint");
      setScalarPreservingComment(epMap, "compatibility", model.endpoint.compatibility);
      setScalarPreservingComment(epMap, "base_url", model.endpoint.base_url);
    } else {
      primaryMap.delete("endpoint");
    }
  }
}

function locateTargetMap(doc: Document, inlineMemberId: string | undefined, file: string): YAMLMap {
  if (!isMap(doc.contents)) throw new BoundaryError(`Expected a YAML mapping in ${file}.`, 422);
  if (!inlineMemberId) return doc.contents;
  const members = doc.contents.get("members", true);
  if (!isSeq(members)) throw new BoundaryError(`Expected members sequence in ${file}.`, 422);
  for (const item of members.items) {
    if (isMap(item) && item.get("id") === inlineMemberId) return item;
  }
  throw new BoundaryError(`Could not find inline member ${inlineMemberId} in ${file}.`, 409);
}

/** Rewrites only runtime and/or execution.model.primary in an agent's real root Spawnfile. */
export async function patchAgentSpawnfile(
  root: string,
  agentIdInput: unknown,
  patchInput: { runtime?: unknown; model?: unknown; expectedHash?: unknown },
): Promise<PatchedAgentSpawnfile> {
  const agentId = typeof agentIdInput === "string" ? agentIdInput.trim() : "";
  if (!agentId) throw new BoundaryError("Agent id is required.", 400);
  const expectedHash = typeof patchInput.expectedHash === "string" ? patchInput.expectedHash.trim() : "";
  if (!HASH_PATTERN.test(expectedHash)) {
    throw new BoundaryError("The current agent Spawnfile hash is required.", 400);
  }
  let runtime: string | undefined;
  if (patchInput.runtime !== undefined) {
    const trimmed = typeof patchInput.runtime === "string" ? patchInput.runtime.trim() : "";
    if (!RUNTIME_PATTERN.test(trimmed)) throw new BoundaryError("Invalid runtime name.", 422);
    runtime = trimmed;
  }
  const model = patchInput.model !== undefined ? validateModelTarget(patchInput.model) : undefined;
  if (runtime === undefined && model === undefined) {
    throw new BoundaryError("Specify a runtime or model change.", 400);
  }

  return withFolderLock(root, async () => {
    const manifests = await resolveAgentManifests(root);
    const match =
      manifests.find((m) => m.id === agentId)
      ?? manifests.find((m) => m.docName === agentId)
      ?? manifests.find((m) => m.slot === agentId);
    if (!match) {
      throw new BoundaryError(
        `No root Spawnfile found for agent "${agentId}". Export Spawnfile sources to this folder first.`,
        409,
      );
    }
    const rawBuf = await readContained(root, match.file);
    if (!rawBuf) throw new BoundaryError(`Agent Spawnfile is missing: ${match.file}`, 409);
    if (sha256(rawBuf) !== expectedHash) {
      throw new BoundaryError("The agent Spawnfile changed on disk. Reload before saving.", 409);
    }
    const raw = rawBuf.toString("utf8");
    const useCrlf = raw.includes("\r\n");
    const doc = parseDocument(raw);
    if (doc.errors.length) throw new BoundaryError(`Could not parse ${match.file} as YAML.`, 422);

    const targetMap = locateTargetMap(doc, match.inlineMemberId, match.file);
    patchTargetMap(doc, targetMap, runtime, model);
    const serialized = doc.toString({ lineWidth: 0 });
    const nextText = useCrlf ? serialized.replace(/\r?\n/g, "\r\n") : serialized;

    const info = await inspectContained(root, match.file);
    if (!info.exists || !info.isFile) throw new BoundaryError(`Cannot write to non-file: ${match.file}`, 409);
    const mode = (await fs.stat(info.abs)).mode & 0o777;
    await ensureDirContained(root, ".noopolis");
    const tmp = path.join(root, ".noopolis", ".agent-patch-" + randomUUID());
    try {
      await fs.writeFile(tmp, nextText, { flag: "wx", mode: mode || 0o644 });
      await inspectContained(root, match.file);
      // Re-check right before the swap: an editor outside Noopolis may have saved meanwhile.
      // (A plain filesystem has no compare-and-swap; this narrows the window to the rename itself.)
      const latest = await readContained(root, match.file);
      if (!latest || sha256(latest) !== expectedHash) {
        throw new BoundaryError("The agent Spawnfile changed on disk. Reload before saving.", 409);
      }
      await fs.rename(tmp, info.abs);
    } finally {
      await fs.rm(tmp, { force: true });
    }

    const updatedJs = targetMap.toJS(doc) as { runtime?: Runtime; execution?: Record<string, unknown> };
    return {
      file: match.file,
      agentId,
      hash: sha256(nextText),
      ...(updatedJs.runtime !== undefined ? { runtime: updatedJs.runtime } : {}),
      ...(updatedJs.execution !== undefined ? { execution: updatedJs.execution } : {}),
    };
  });
}
