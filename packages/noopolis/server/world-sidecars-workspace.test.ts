import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test, type TestContext } from "vitest";
import { strToU8, zipSync } from "fflate";
import { designFiles, openDesign } from "@noopolis/builder/export";
import { DATA_FILE_MAX_CODE_UNITS, type ProjectFiles, type Society } from "@noopolis/model";
import { startNoopolis } from "./server.ts";
import { loadWorkspace } from "./workspace.ts";

const sha256Hex = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Deterministic incompressible ASCII payload of approximately `targetBytes` bytes. */
function noisyText(targetBytes: number, seed: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const chunkLen = 65536;
  const buf = new Uint8Array(chunkLen);
  let state = seed >>> 0;
  for (let i = 0; i < chunkLen; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    buf[i] = alphabet.charCodeAt((state >>> 26) & 63);
  }
  const base = Buffer.from(buf).toString("ascii");
  const parts: string[] = [];
  let remaining = targetBytes;
  let counter = 0;
  while (remaining > 0) {
    const tag = (counter++).toString(36).padStart(4, "0");
    const take = Math.min(remaining, chunkLen);
    parts.push(tag + base.slice(tag.length, take));
    remaining -= take;
  }
  return parts.join("");
}

async function tempDir(t: TestContext, prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function buildBigSidecarWorld(tag: string, sizeEach = 10_500_000) {
  const places = JSON.stringify({
    plaza: { label: "Central Plaza " + tag, note: noisyText(sizeEach, 101) },
    station: { label: "North Station" },
  }) + "\n";
  const routes = JSON.stringify({
    walk: { from: "plaza", to: "station", travel_ticks: 2, note: noisyText(sizeEach, 202) },
  }) + "\n";
  const simfile = [
    'simfile_version: "0.2"',
    "name: big-city",
    "spawnfile: ./Spawnfile",
    "clock:",
    "  seed: big-city",
    "  tick: 1s",
    "data:",
    "  places:",
    "    path: ./world-data/places.json",
    `    sha256: ${sha256Hex(places)}`,
    "  routes:",
    "    path: ./data/routes.json",
    `    sha256: ${sha256Hex(routes)}`,
    "presence:",
    "  ada: plaza",
    "",
  ].join("\n");
  return { places, routes, simfile };
}

test("open, save, reopen and export a world with 20 MiB of sidecars without inlining them", async (t) => {
  const root = await tempDir(t, "noopolis-sidecar-20m-");
  await mkdir(path.join(root, "world-data"), { recursive: true });
  await mkdir(path.join(root, "data"), { recursive: true });
  await writeFile(
    path.join(root, "Spawnfile"),
    [
      'spawnfile_version: "0.1"',
      "kind: team",
      "name: big-city",
      "members:",
      "  - id: ada",
      "    runtime: openclaw",
      "",
    ].join("\n"),
  );
  const initial = buildBigSidecarWorld("v1");
  assert.ok(initial.places.length + initial.routes.length > 20 * 1024 * 1024);
  await writeFile(path.join(root, "Simfile"), initial.simfile);
  await writeFile(path.join(root, "world-data", "places.json"), initial.places);
  await writeFile(path.join(root, "data", "routes.json"), initial.routes);

  const { server, url, token } = await startNoopolis({ folder: root, port: 0 });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");

  // 1. Open over HTTP: GET /api/workspace stays small and exposes sidecar digests separately.
  const getRes = await fetch(new URL("api/workspace", url), { headers: { "X-Noopolis-Token": token } });
  assert.equal(getRes.status, 200);
  const rawGet = await getRes.text();
  assert.ok(rawGet.length < 500_000, `GET /api/workspace should not inline 20 MiB sidecars (got ${rawGet.length})`);
  const opened = JSON.parse(rawGet) as {
    revision: string;
    society: Society;
    sidecars?: Record<string, string>;
  };
  assert.equal(opened.society.worldFiles?.["world-data/places.json"], undefined);
  assert.equal(opened.society.worldFiles?.["data/routes.json"], undefined);
  assert.deepEqual(opened.sidecars, {
    "world-data/places.json": sha256Hex(initial.places),
    "data/routes.json": sha256Hex(initial.routes),
  });

  // Fetch each sidecar individually via GET /api/workspace/sidecar.
  for (const [rel, expected] of [
    ["world-data/places.json", initial.places],
    ["data/routes.json", initial.routes],
  ] as const) {
    const scRes = await fetch(new URL(`api/workspace/sidecar?path=${encodeURIComponent(rel)}`, url), {
      headers: { "X-Noopolis-Token": token },
    });
    assert.equal(scRes.status, 200);
    assert.equal(await scRes.text(), expected);
  }

  // 2. Save over HTTP without changing sidecars (small POST body, well under 2 MiB MAX_BODY).
  const edited: Society = { ...opened.society, name: "Big City Edited" };
  const saveRes = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "X-Noopolis-Token": token },
    body: JSON.stringify({ revision: opened.revision, society: edited, sidecars: opened.sidecars }),
  });
  assert.equal(saveRes.status, 200);
  const saved = (await saveRes.json()) as {
    revision: string;
    target: string;
    society: Society;
    sidecars?: Record<string, string>;
  };
  assert.equal(saved.society.name, "Big City Edited");
  assert.deepEqual(saved.sidecars, opened.sidecars);

  // Verify society.json on disk is small and sidecars were written as their own files.
  const societyStat = await stat(path.join(root, saved.target, "society.json"));
  assert.ok(societyStat.size < 500_000, `society.json should stay small (got ${societyStat.size})`);
  assert.equal(await readFile(path.join(root, saved.target, "world-data", "places.json"), "utf8"), initial.places);
  assert.equal(await readFile(path.join(root, saved.target, "data", "routes.json"), "utf8"), initial.routes);

  // 3. Modify a 10.5 MiB sidecar, upload via PUT /api/workspace/sidecar, then save via POST /api/workspace.
  const updated = buildBigSidecarWorld("v2");
  const putRes = await fetch(
    new URL(`api/workspace/sidecar?path=${encodeURIComponent("world-data/places.json")}`, url),
    {
      method: "PUT",
      headers: { Origin: origin, "Content-Type": "text/plain; charset=utf-8", "X-Noopolis-Token": token },
      body: updated.places,
    },
  );
  assert.equal(putRes.status, 200);
  const putJson = (await putRes.json()) as { sha256: string };
  assert.equal(putJson.sha256, sha256Hex(updated.places));

  const updatedSociety: Society = {
    ...saved.society,
    worldFiles: { ...saved.society.worldFiles, Simfile: updated.simfile },
  };
  const save2Res = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "X-Noopolis-Token": token },
    body: JSON.stringify({
      revision: saved.revision,
      society: updatedSociety,
      sidecars: {
        "world-data/places.json": sha256Hex(updated.places),
        "data/routes.json": sha256Hex(initial.routes),
      },
    }),
  });
  assert.equal(save2Res.status, 200);

  // 4. Reopen from disk via loadWorkspace and confirm both 10.5 MiB sidecars round-trip.
  const reopened = (await loadWorkspace(root)).view;
  assert.ok(reopened.society);
  assert.equal(reopened.society.name, "Big City Edited");
  assert.equal(reopened.society.worldFiles?.["world-data/places.json"], updated.places);
  assert.equal(reopened.society.worldFiles?.["data/routes.json"], initial.routes);

  // 5. Export via designFiles -> ZIP -> openDesign AND extract to fresh folder -> loadWorkspace.
  const exported: ProjectFiles = designFiles(reopened.society);
  const designJson = String(exported["noopolis.json"]);
  assert.ok(designJson.length < 500_000, `noopolis.json should stay small (got ${designJson.length})`);
  assert.equal(exported["world-data/places.json"], updated.places);
  assert.equal(exported["data/routes.json"], initial.routes);

  const zipBytes = zipSync(
    Object.fromEntries(
      Object.entries(exported).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v]),
    ),
    { level: 0 },
  );
  assert.ok(zipBytes.byteLength > 20 * 1024 * 1024, `ZIP exceeds 20 MB (${zipBytes.byteLength})`);
  const fromZip = await openDesign(new File([zipBytes], "big-city-spawnfile.zip"));
  assert.equal(fromZip.name, "Big City Edited");
  assert.equal(fromZip.worldFiles?.["world-data/places.json"], updated.places);
  assert.equal(fromZip.worldFiles?.["data/routes.json"], initial.routes);

  const extractedDir = await tempDir(t, "noopolis-sidecar-extracted-");
  for (const [rel, body] of Object.entries(exported)) {
    const file = path.join(extractedDir, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }
  const reopenedExport = (await loadWorkspace(extractedDir)).view;
  assert.equal(reopenedExport.society?.worldFiles?.["world-data/places.json"], updated.places);
  assert.equal(reopenedExport.society?.worldFiles?.["data/routes.json"], initial.routes);
}, 60_000);

test("workspace limits stay enforced: POST /api/workspace 2 MiB, PUT sidecar 16 MiB and path allowlist, noopolis.json 5 MB", async (t) => {
  const root = await tempDir(t, "noopolis-sidecar-limits-");
  const { server, url, token } = await startNoopolis({ folder: root, port: 0 });
  t.onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const origin = url.replace(/\/$/, "");

  // POST /api/workspace still rejects bodies > 2 MiB with 413.
  const hugePost = await fetch(new URL("api/workspace", url), {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json", "X-Noopolis-Token": token },
    body: JSON.stringify({ pad: "x".repeat(2 * 1024 * 1024 + 100) }),
  });
  assert.equal(hugePost.status, 413);

  // PUT /api/workspace/sidecar rejects disallowed paths.
  const badPath = await fetch(new URL("api/workspace/sidecar?path=noopolis.json", url), {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "text/plain; charset=utf-8", "X-Noopolis-Token": token },
    body: "{}",
  });
  assert.equal(badPath.status, 400);

  // PUT /api/workspace/sidecar rejects sidecars exceeding 16 MiB code units with 413.
  const hugeSidecar = await fetch(new URL("api/workspace/sidecar?path=world-data/places.json", url), {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "text/plain; charset=utf-8", "X-Noopolis-Token": token },
    body: "{" + " ".repeat(DATA_FILE_MAX_CODE_UNITS) + "}",
  });
  assert.equal(hugeSidecar.status, 413);

  // Combined staged sidecars exceeding 64 MiB are rejected with 413 before storing.
  const chunk14m = "{" + " ".repeat(14 * 1024 * 1024 - 2) + "}";
  for (const name of ["a.json", "b.json", "c.json", "d.json"]) {
    const ok = await fetch(new URL(`api/workspace/sidecar?path=world-data/${name}`, url), {
      method: "PUT",
      headers: { Origin: origin, "Content-Type": "text/plain; charset=utf-8", "X-Noopolis-Token": token },
      body: chunk14m,
    });
    assert.equal(ok.status, 200);
  }
  const fifthOver64m = await fetch(new URL("api/workspace/sidecar?path=world-data/e.json", url), {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "text/plain; charset=utf-8", "X-Noopolis-Token": token },
    body: chunk14m,
  });
  assert.equal(fifthOver64m.status, 413);

  // openDesign still rejects a ZIP whose noopolis.json exceeds 5,000,000 bytes.
  const hugeDesignZip = zipSync({ "noopolis.json": strToU8(" ".repeat(5_000_001)) }, { level: 0 });
  await assert.rejects(openDesign(new File([hugeDesignZip], "huge-design.zip")), /Choose a Noopolis design ZIP/);
}, 30_000);
