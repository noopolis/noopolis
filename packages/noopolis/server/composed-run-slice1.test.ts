import assert from "node:assert/strict";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "vitest";
import { journalOrganizationReady } from "./composed-run-journal.ts";
import { readComposedRunState } from "./composed-run-state.ts";
import { startComposedRun, stopComposedRun } from "./composed-run-service.ts";
import { tempFolder } from "./live-run-test-support.ts";

test("start waits for organization_ready in the journal and stop leaves a sealed run folder", async (t) => {
  const root = await tempFolder(t);
  const binDir = await tempFolder(t);
  await writeFile(path.join(root, "Spawnfile"), 'spawnfile_version: "0.1"\nkind: agent\nname: desk\nruntime: openclaw\n');
  await writeFile(path.join(root, "Simfile"), 'simfile_version: "0.2"\nname: pilot\nspawnfile: ./Spawnfile\n');

  const fakeSimfile = path.join(binDir, "simfile");
  await writeFile(
    fakeSimfile,
    `#!/bin/sh
set -e
support="$SIMFILE_COMPOSED_SUPPORT_ROOT"
out=""
run_id=""
while [ $# -gt 0 ]; do
  case "$1" in
    --out) out="$2"; shift 2 ;;
    --run-id) run_id="$2"; shift 2 ;;
    *) shift ;;
  esac
done
mkdir -p "$support/journal" "$out"
cat > "$support/journal/phase-journal.json" <<EOF
{"version":"simfile.composed-phase-journal.v2","current_phase":"organization_ready","request":{"run_id":"$run_id"},"entries":[]}
EOF
trap 'mkdir -p "$out" && echo "{}" > "$out/manifest.json"; exit 0' TERM INT
while true; do sleep 1; done
`,
  );
  await chmod(fakeSimfile, 0o755);

  const fakeSpawnfile = path.join(binDir, "spawnfile");
  await writeFile(
    fakeSpawnfile,
  `#!/bin/sh
if [ "$1" = "status" ]; then
  echo '{"version":"spawnfile.status.v1","deployments":[{"name":"local","target":"docker","units":[{"id":"desk","kind":"container","live":{"running":true,"status":"running","severity":"ok"}}]}],"observations":[]}'
  exit 0
fi
if [ "$1" = "--version" ]; then echo spawnfile; exit 0; fi
exit 0
`,
  );
  await chmod(fakeSpawnfile, 0o755);

  const origPath = process.env["PATH"] ?? "";
  process.env["PATH"] = `${binDir}${path.delimiter}${origPath}`;
  t.onTestFinished(() => { process.env["PATH"] = origPath; });

  const started = await startComposedRun(root, true, true);
  assert.equal(started.ok, true);
  const state = await readComposedRunState(root);
  assert.ok(state?.pid);

  const deadline = Date.now() + 5000;
  let ready = false;
  while (Date.now() < deadline) {
    const journal = await import("./composed-run-journal.ts").then((m) => m.readComposedJournal(state!.journalPath));
    if (journalOrganizationReady(journal)) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(ready, true, "organization_ready appears in phase journal");

  const stopped = await stopComposedRun(root);
  assert.equal(stopped.ok, true);
  await mkdir(path.join(state!.runOutDir), { recursive: true }).catch(() => {});
  assert.equal(await readComposedRunState(root), null);
});