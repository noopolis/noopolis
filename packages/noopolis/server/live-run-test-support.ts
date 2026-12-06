import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestContext } from "vitest";
import type { LiveRunProbes } from "./live-run-probes.ts";

export async function tempFolder(t: TestContext): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "noopolis-live-run-"));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

export function stubProbes(overrides: Partial<LiveRunProbes> = {}): LiveRunProbes {
  return {
    async detectMachine() {
      return {
        platform: "darwin",
        osLabel: "macOS",
        arch: "arm64",
        cpuModel: "Apple M3",
        cpuCores: 12,
        memoryTotalBytes: 36 * 1024 ** 3,
        docker: { installed: true, running: true, version: "27.0.0" },
      };
    },
    async sampleStats() {
      return {
        cpuPercent: 18,
        memoryUsedBytes: 12 * 1024 ** 3,
        memoryTotalBytes: 36 * 1024 ** 3,
        containers: { available: true, running: 2, total: 4 },
        sampledAt: 1700000000000,
      };
    },
    async detectAuth() {
      return [
        { id: "claude-code", label: "Claude Code", installed: true, loggedIn: true, detail: "Signed in" },
        { id: "codex", label: "Codex", installed: true, loggedIn: false, detail: "Not signed in" },
        { id: "ollama", label: "Ollama", installed: false, loggedIn: false, running: false, models: [], detail: "Not installed" },
      ];
    },
    async detectClis() {
      return {
        spawnfile: { installed: false, installCommand: "npm install -g spawnfile" },
        simfile: { installed: false },
      };
    },
    async probeRun(_root, installed) {
      return installed
        ? { state: "stopped", running: false, detail: "Stopped" }
        : { state: "unavailable", running: false, detail: "Spawnfile CLI not installed" };
    },
    async probeMoltnet() {
      return { reachable: false, probed: false, detail: "Offline" };
    },
    async controlRun(_root, _action, installed) {
      return installed
        ? { ok: true, running: false, message: "Stopped" }
        : { ok: false, running: false, message: "Spawnfile CLI not found. Run: npm install -g spawnfile" };
    },
    ...overrides,
  };
}

export function rawRequest(port: number, reqPath: string, headers: Record<string, string>): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: reqPath, method: "GET", headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}
