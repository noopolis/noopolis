import { gzipSync } from "node:zlib";

interface File {
  type: string;
  code?: string;
  source?: string | Uint8Array;
  imports?: readonly string[];
  modules?: Record<string, unknown>;
}

const cityEntry = /(?:^|\/)(?:client|projects|workbench|city-layout|services|manifest|session-compile-worker|amsterdam-landmark-builders)-[^/]+\.js$/;
const delayedFile = /(?:^|\/)((?:engine-payload-(?:city|walking)|mind-payload|mind-session-worker|own-choice-session-worker|morning-session-worker|session-compile(?!-worker-)|session-record-worker))-[^/]+\.js$/;
const delayedModule = /\/(?:engine-payload-(?:city|walking)|mind-payload)\.ts$/;

const optionalPanel = /\/(?:Inspector|SystemsPanel|LinkSheet|LibraryPage|SendToGitHubForm|MeasureDock|BuildDock|TimelineDrawer|SessionActivityPanel|person-glb-layer)(?:-[^/]+)?\.(?:js|tsx?)$/;

const limits = { city: 3_650_000, live: 1_730_000, ownChoice: 1_850_000 };

function size(file: File): number {
  return gzipSync(file.type === "chunk" ? file.code ?? "" : file.source ?? "").length;
}

/** Budget for the cold city picture and the distinct code fetched afterward to run a session. */
export function assertOpeningPhaseBudget(bundle: Record<string, File>, budget = limits): void {
  const opening = new Set<string>();
  const pending = Object.keys(bundle).filter(file => cityEntry.test(file));
  while (pending.length) {
    const name = pending.pop()!;
    const chunk = bundle[name];
    if (!chunk || opening.has(name)) continue;
    if (delayedFile.test(name) || Object.keys(chunk.modules ?? {}).some(id => delayedModule.test(id))) {
      throw Error("Session code is in the first city picture: " + name);
    }
    const optional = Object.keys(chunk.modules ?? {}).filter(id => optionalPanel.test(id));
    if (optionalPanel.test(name) || optional.length) {
      throw Error("An optional panel or close-up model is in the first city picture: " + [name, ...optional].join(", "));
    }
    opening.add(name);
    pending.push(...(chunk.imports ?? []));
  }
  const bytes = [...opening].reduce((sum, name) => sum + size(bundle[name]!), 0);
  if (bytes > budget.city) throw Error(`First city picture code is ${bytes} gzip bytes. Budget is ${budget.city}.`);

  // A root worker has its own build graph, which can emit a second copy of the same named asset.
  // The city and walking engines are alternatives.
  const delayed = new Map<string, number>();
  for (const [name, chunk] of Object.entries(bundle)) {
    const match = delayedFile.exec(name);
    const kind = match?.[1];
    if (!kind) continue;
    const role = kind.startsWith("engine-payload-") ? "engine" : kind;
    delayed.set(role, Math.max(delayed.get(role) ?? 0, size(chunk)));
  }
  const ownChoice = (delayed.get("own-choice-session-worker") ?? 0) + (delayed.get("morning-session-worker") ?? 0);
  const live = [...delayed.values()].reduce((sum, bytes) => sum + bytes, 0) - ownChoice;
  if (live > budget.live) throw Error(`Code after the first city picture is ${live} gzip bytes. Budget is ${budget.live}.`);
  if (ownChoice > budget.ownChoice) throw Error(`Own-choice session code is ${ownChoice} gzip bytes. Budget is ${budget.ownChoice}.`);
}
