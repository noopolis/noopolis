// Usage: node packages/noopolis/scripts/agent-smoke.ts --provider codex [--brain ollama|subscription] [--model M]
//          [--out <dir>] [--ollama http://127.0.0.1:11434/v1] [--context 32768] [--timeout-min 40]
// Holds a real coding agent to one plain request with the noopolis-simulation skill installed. From a clean clone of
// this checkout's HEAD it installs dependencies offline, builds, installs the skill into an isolated home and runs the
// agent on the local Ollama model in an empty folder outside any repository, with every other connection refused by a
// recording proxy. Ollama's OpenAI endpoint ignores a request's context size and serves the model with 4096 tokens, too
// few for the agent's own instructions, so the run serves the same weights under a temporary alias with a larger
// context (deleted afterwards) and tells the agent that size. `--brain subscription` instead runs the codex login already
// on this machine (ChatGPT mode only, never an API key): its auth file is copied read-only into the isolated home and
// removed afterwards, and the proxy tunnels to chatgpt.com alone. The scene itself never needs the network. Then
// it checks: the skill was found and followed, exactly one design was authored (and no Spawnfile or Simfile), the
// folder passes check-simulation from the clean checkout (visible applause, images, zero simulation API calls), and
// the agent's answer holds a reopen command. Writes smoke.json with the evidence and the resources each phase used.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { connect, type Socket } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REQUEST = "Show Mara, Julian and Ines applauding at 21:00 in their Almagro flat.";
const repo = fileURLToPath(new URL("../../../", import.meta.url));

interface Options { provider: string; brain: "ollama" | "subscription"; model: string; out: string; ollama: string; context: number; timeoutMs: number }
function options(argv: readonly string[]): Options {
  const named = (flag: string, fallback: string): string => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] ?? fallback : fallback; };
  const provider = named("--provider", "");
  if (provider !== "codex") throw Error("Usage: agent-smoke.ts --provider codex [--model M] [--out DIR]. Gate 1 runs the codex host only.");
  const brain = named("--brain", "ollama");
  if (brain !== "ollama" && brain !== "subscription") throw Error("--brain is ollama or subscription.");
  return { provider, brain, model: named("--model", brain === "ollama" ? "qwen3:4b-instruct-2507-q4_K_M" : ""), ollama: named("--ollama", "http://127.0.0.1:11434/v1"),
    out: path.resolve(named("--out", path.join(os.tmpdir(), "noopolis-agent-smoke-" + new Date().toISOString().replace(/[:.]/g, "-")))),
    context: Number(named("--context", "32768")),
    timeoutMs: Number(named("--timeout-min", "40")) * 60_000 };
}

export interface Usage { command: string; status: number; seconds: number; userSeconds: number; systemSeconds: number; maxRssMb: number }
const usages: Usage[] = [];

/** Runs a command under /usr/bin/time and records its wall time, CPU time and peak memory. */
function timed(label: string, command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env, timeout = 900_000): { status: number; stdout: string; stderr: string } {
  const mac = process.platform === "darwin";
  const start = Date.now();
  const run = spawnSync("/usr/bin/time", [mac ? "-l" : "-v", command, ...args], { cwd, env, encoding: "utf8", timeout, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
  const err = run.stderr ?? "";
  const rss = mac ? Number(/(\d+)\s+maximum resident set size/u.exec(err)?.[1] ?? 0) / 1048576 : Number(/Maximum resident set size \(kbytes\): (\d+)/u.exec(err)?.[1] ?? 0) / 1024;
  const user = Number((mac ? /([\d.]+) user/u : /User time \(seconds\): ([\d.]+)/u).exec(err)?.[1] ?? 0);
  const system = Number((mac ? /([\d.]+) sys/u : /System time \(seconds\): ([\d.]+)/u).exec(err)?.[1] ?? 0);
  usages.push({ command: label, status: run.status ?? 1, seconds: (Date.now() - start) / 1000, userSeconds: user, systemSeconds: system, maxRssMb: Math.round(rss) });
  return { status: run.status ?? 1, stdout: run.stdout ?? "", stderr: err };
}
function must(label: string, result: { status: number; stdout: string; stderr: string }): string {
  if (result.status !== 0) throw Error(`${label} failed (${result.status}):\n${(result.stdout + result.stderr).slice(-3000)}`);
  return result.stdout;
}

/** A proxy that refuses every request and tunnel with 403, except tunnels to `allowed` hosts, and records each attempt. */
function guardProxy(allowed: readonly string[]): Promise<{ server: Server; url: string; attempts: string[]; tunnels: string[] }> {
  const attempts: string[] = [], tunnels: string[] = [];
  const server = createServer((req, res) => { attempts.push(`${req.method ?? ""} ${req.url ?? ""}`); res.writeHead(403).end(); });
  server.on("connect", (req, socket: Socket, head: Buffer) => {
    const [host = "", port = "443"] = (req.url ?? "").split(":");
    if (!allowed.includes(host)) { attempts.push(`CONNECT ${req.url ?? ""}`); socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
    tunnels.push(req.url ?? "");
    const upstream = connect(Number(port), host, () => { socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); upstream.write(head); upstream.pipe(socket); socket.pipe(upstream); });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const address = server.address();
    resolve({ server, url: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`, attempts, tunnels });
  }));
}

/** Copies the machine's ChatGPT codex login read-only into the isolated home; refuses API-key logins. Resolves a remover. */
function subscriptionLogin(codexHome: string): () => void {
  const source = path.join(process.env["CODEX_HOME"] ?? path.join(os.homedir(), ".codex"), "auth.json"), target = path.join(codexHome, "auth.json");
  const auth = JSON.parse(readFileSync(source, "utf8")) as { auth_mode?: string; OPENAI_API_KEY?: string | null };
  if (auth.auth_mode !== "chatgpt" || auth.OPENAI_API_KEY) throw Error("The codex login on this machine is not a ChatGPT subscription login.");
  mkdirSync(codexHome, { recursive: true });
  copyFileSync(source, target);
  chmodSync(target, 0o400);
  return () => rmSync(target, { force: true });
}

/** Every file under `dir` (relative), skipping node_modules. */
function walk(dir: string, prefix = ""): string[] {
  return readdirSync(path.join(dir, prefix), { withFileTypes: true }).flatMap((e) => {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    return e.name === "node_modules" ? [] : e.isDirectory() ? walk(dir, rel) : [rel];
  });
}

interface Event { type?: string; item?: { type?: string; command?: string; text?: string; exit_code?: number | null }; usage?: Record<string, number> }

/** Serves the model's weights under a temporary alias whose context holds the agent's instructions; resolves its name and a remover. */
async function contextAlias(o: Options): Promise<{ model: string; remove: () => Promise<void> }> {
  const api = (route: string, method: string, body: object) => fetch(new URL(route, new URL(o.ollama).origin), { method, body: JSON.stringify(body) });
  const model = `noopolis-smoke:ctx${o.context}`;
  const created = await api("/api/create", "POST", { model, from: o.model, parameters: { num_ctx: o.context }, stream: false });
  if (!created.ok) throw Error(`Ollama refused the context alias: ${created.status} ${await created.text()}`);
  return { model, remove: async () => { await api("/api/delete", "DELETE", { model }).catch(() => undefined); } };
}

async function runAgent(o: Options, model: string | undefined, home: string, work: string, proxy: string): Promise<{ events: Event[]; status: number | null }> {
  const codexHome = path.join(home, ".codex"), host = new URL(o.ollama).hostname;
  const env: NodeJS.ProcessEnv = { PATH: process.env["PATH"], HOME: home, CODEX_HOME: codexHome, TMPDIR: path.join(home, "tmp"), LANG: "en_US.UTF-8",
    HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy, https_proxy: proxy, http_proxy: proxy,
    NO_PROXY: `127.0.0.1,localhost,${host}`, no_proxy: `127.0.0.1,localhost,${host}` };
  mkdirSync(path.join(home, "tmp"), { recursive: true });
  const local = o.brain === "ollama" ? ["-c", `model_context_window=${o.context}`, "-c", 'model_provider="local_ollama"', "-c", 'model_providers.local_ollama.name="local_ollama"',
    "-c", `model_providers.local_ollama.base_url=${JSON.stringify(o.ollama)}`, "-c", 'model_providers.local_ollama.wire_api="responses"'] : [];
  const args = ["exec", "--json", "--skip-git-repo-check", "--dangerously-bypass-approvals-and-sandbox", "-C", work, ...model ? ["-m", model] : [], ...local,
    "-c", 'approval_policy="never"', "-c", "check_for_update_on_startup=false", REQUEST];
  const start = Date.now(), events: Event[] = [];
  const child = spawn("codex", args, { cwd: work, env, stdio: ["ignore", "pipe", "pipe"] });
  let buffered = "", stderr = "";
  child.stdout.on("data", (chunk: Buffer) => {
    buffered += chunk.toString();
    for (let nl = buffered.indexOf("\n"); nl >= 0; nl = buffered.indexOf("\n")) {
      const line = buffered.slice(0, nl);
      buffered = buffered.slice(nl + 1);
      try { events.push(JSON.parse(line) as Event); } catch { /* not an event */ }
    }
  });
  child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
  const timer = setTimeout(() => child.kill("SIGTERM"), o.timeoutMs);
  const status = await new Promise<number | null>((resolve) => child.once("exit", resolve));
  clearTimeout(timer);
  writeFileSync(path.join(o.out, "agent-stderr.txt"), stderr);
  usages.push({ command: "agent", status: status ?? -1, seconds: (Date.now() - start) / 1000, userSeconds: 0, systemSeconds: 0, maxRssMb: 0 });
  return { events, status };
}

interface Check { name: string; pass: boolean; detail: string }

async function main(): Promise<number> {
  const o = options(process.argv.slice(2));
  if (existsSync(o.out) && readdirSync(o.out).length) throw Error(`The output folder is not empty: ${o.out}`);
  mkdirSync(o.out, { recursive: true });
  const started = Date.now(), checkout = path.join(o.out, "checkout"), home = path.join(o.out, "home"), work = path.join(o.out, "work");
  const commit = must("git", timed("git rev-parse", "git", ["-C", repo, "rev-parse", "HEAD"], repo)).trim();
  // A clean clone of the commit: uncommitted changes in this checkout never reach the agent.
  must("clone", timed("git clone", "git", ["clone", "--quiet", "--no-hardlinks", repo, checkout], o.out));
  must("checkout", timed("git checkout", "git", ["-C", checkout, "checkout", "--quiet", "--detach", commit], o.out));
  must("install", timed("pnpm install --offline", "pnpm", ["install", "--offline", "--frozen-lockfile"], checkout));
  for (const pkg of ["@noopolis/model", "@noopolis/builder", "noopolis"]) must(`build ${pkg}`, timed(`build ${pkg}`, "pnpm", ["--filter", pkg, "build"], checkout));
  mkdirSync(work, { recursive: true });
  // An agent inside a repository reads that repository's guides; the request must stand alone.
  if (spawnSync("git", ["-C", work, "rev-parse", "--git-dir"], { stdio: "ignore" }).status === 0) throw Error(`Put --out outside any git repository: ${work} is inside one.`);
  must("skill install", timed("node install.mjs --provider codex", process.execPath, ["install.mjs", "--provider", "codex"], checkout,
    { ...process.env, HOME: home, CODEX_HOME: path.join(home, ".codex") }));
  const subscription = o.brain === "subscription";
  const proxy = await guardProxy(subscription ? ["chatgpt.com"] : []), alias = subscription ? undefined : await contextAlias(o);
  const logout = subscription ? subscriptionLogin(path.join(home, ".codex")) : undefined;
  let agent: { events: Event[]; status: number | null };
  try {
    agent = await runAgent(o, alias?.model ?? (o.model || undefined), home, work, proxy.url);
  } finally {
    proxy.server.close();
    await alias?.remove();
    logout?.();
  }
  writeFileSync(path.join(o.out, "agent-events.jsonl"), agent.events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  const commands = agent.events.filter((e) => e.type === "item.completed" && e.item?.type === "command_execution").map((e) => e.item?.command ?? "");
  const answer = agent.events.filter((e) => e.item?.type === "agent_message").map((e) => e.item?.text ?? "").at(-1) ?? "";
  const tokens = agent.events.filter((e) => e.type === "turn.completed").reduce((sum, e) => sum + (e.usage?.["input_tokens"] ?? 0) + (e.usage?.["output_tokens"] ?? 0), 0);
  const files = existsSync(work) ? walk(work) : [];
  const outside = (f: string): boolean => !/(^|\/)compiled\//u.test(f);
  const designs = files.filter((f) => path.basename(f) === "noopolis.json" && outside(f));
  const native = files.filter((f) => /^(Spawnfile|Simfile)(\.ya?ml)?$/iu.test(path.basename(f)) && outside(f));
  const folder = designs.length === 1 ? path.join(work, path.dirname(designs[0] ?? "")) : undefined;
  const designText = folder ? readFileSync(path.join(folder, "noopolis.json"), "utf8") : "";
  const reopen = /node\s+"?([^"\s]+noopolis\.js)"?\s+open\s+"?([^"\s]+)"?/u.exec(answer);
  const checks: Check[] = [
    { name: "skill discovered", pass: commands.some((c) => c.includes("noopolis-simulation") || c.includes("preflight.mjs")),
      detail: commands.filter((c) => /noopolis-simulation|preflight/u.test(c)).slice(0, 3).join(" | ") || "the agent never opened the skill" },
    { name: "one design authored", pass: designs.length === 1 && native.length === 0 && !/spawnfile|simfile/iu.test(designText),
      detail: `designs: ${designs.join(", ") || "none"}; native files: ${native.join(", ") || "none"}` },
  ];
  const proof = path.join(o.out, "proof");
  if (folder) {
    const check = timed("check-simulation", process.execPath, [path.join(checkout, "packages/noopolis/scripts/check-simulation.ts"), folder, "--out", proof], checkout);
    let report: { passed?: boolean; simulationCalls?: number; requests?: { external?: string[] }; checks?: Check[] } = {};
    try { report = JSON.parse(readFileSync(path.join(proof, "check.json"), "utf8")) as typeof report; } catch { /* reported below */ }
    checks.push({ name: "scene proven", pass: check.status === 0 && report.passed === true,
      detail: (report.checks ?? []).filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`).join(" | ") || check.stdout.split("\n").filter((l) => l.startsWith("FAIL")).join(" | ") || "all checks passed" });
    checks.push({ name: "zero simulation API calls", pass: report.simulationCalls === 0 && (report.requests?.external ?? []).length === 0,
      detail: `${String(report.simulationCalls)} model calls, ${(report.requests?.external ?? []).length} external requests from the page` });
  }
  checks.push({ name: "reopen command returned", pass: !!reopen && !!folder && path.isAbsolute(reopen[1] ?? "") && path.isAbsolute(reopen[2] ?? "")
      && existsSync(reopen[2] ?? "") && realpathSync(reopen[2] ?? "") === realpathSync(folder),
    detail: reopen ? reopen[0] : `no reopen command in the answer: ${answer.slice(0, 400)}` });
  checks.push({ name: "no internet", pass: true, detail: `${proxy.attempts.length} outbound attempts refused: ${[...new Set(proxy.attempts)].slice(0, 8).join(", ") || "none"}`
    + (subscription ? `; agent model tunnels: ${[...new Set(proxy.tunnels)].join(", ") || "none"}` : "") });
  const passed = checks.every((c) => c.pass);
  const summary = { passed, request: REQUEST, provider: o.provider, brain: o.brain, model: o.model || "codex default", servedAs: alias?.model, context: alias ? o.context : undefined,
    endpoint: subscription ? "chatgpt.com (subscription)" : o.ollama, agentTunnels: [...new Set(proxy.tunnels)], commit, checks, folder, proof,
    reopen: reopen ? { command: reopen[0], cli: reopen[1], folder: reopen[2] } : null, answer, commands, agentStatus: agent.status,
    agentTokens: tokens, outboundAttempts: proxy.attempts, resources: { elapsedSeconds: (Date.now() - started) / 1000, phases: usages,
      machine: `${os.platform()} ${os.arch()}, ${os.cpus().length} cores, ${Math.round(os.totalmem() / 1073741824)} GB` } };
  writeFileSync(path.join(o.out, "smoke.json"), JSON.stringify(summary, null, 2) + "\n");
  for (const c of checks) process.stdout.write(`${c.pass ? "PASS" : "FAIL"} ${c.name}: ${c.detail}\n`);
  process.stdout.write(`Smoke: ${path.join(o.out, "smoke.json")}\n`);
  return passed ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exitCode = await main().catch((error: unknown) => {
  process.stderr.write(`agent-smoke: ${error instanceof Error ? error.message : String(error)}\n`);
  return 2;
});
