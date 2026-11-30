// @ts-check
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/** @typedef {{ payload: { content?: string, tick: number } }} Signal */
/** @typedef {{ id: string, agents?: string[], value?: string }} Token */
/** @typedef {{ network: { id: string }, storage: { kind: string }, pairings?: unknown[], follows?: unknown[], auth: { tokens: Token[] }, server: { listen_addr?: string } }} Origin */
/** @typedef {{ from: { id: string }, parts: { text: string }[] }} Message */

/** @returns {Promise<number>} */
async function localPort() {
  const socket = createServer();
  await new Promise((resolve, reject) => socket.once("error", reject).listen(0, "127.0.0.1", () => resolve(undefined)));
  const port = /** @type {import("node:net").AddressInfo} */ (socket.address()).port;
  await new Promise((resolve, reject) => socket.close((error) => error ? reject(error) : resolve(undefined)));
  return port;
}

// Only the listener address and the ephemeral producer secret change for the test.
/**
 * @param {string} compiled @param {string} work
 * @param {Signal} edition @param {Signal | undefined} stalledEdition
 */
export async function checkDelivery(compiled, work, edition, stalledEdition) {
  const configs = readdirSync(compiled, { recursive: true, encoding: "utf8" }).filter((name) => path.basename(name) === "Moltnet.json");
  const origin = configs.map((name) => /** @type {Origin} */ (JSON.parse(readFileSync(path.join(compiled, name), "utf8"))))
    .find((config) => config.network.id === "press-wire");
  assert.ok(origin, "Spawnfile must compile the press-wire origin");
  assert.equal(origin.storage.kind, "memory");
  assert.ok(!origin.pairings?.length && !origin.follows?.length, "The delivery fixture needs an isolated origin");
  const producer = origin.auth.tokens.find((entry) => entry.id === "producer");
  assert.ok(producer);
  assert.deepEqual(producer.agents, ["kit"]);
  const secret = producer.value = randomBytes(32).toString("hex"), network = origin.network.id;
  const port = await localPort();
  origin.server.listen_addr = "127.0.0.1:" + port;
  const config = path.join(work, "test-Moltnet.json");
  writeFileSync(config, JSON.stringify(origin), { mode: 0o600 });
  const child = spawn(process.env.MOLTNET_BIN || "moltnet", ["start", "--config", config], {
    cwd: work, env: { PATH: process.env.PATH }, stdio: ["ignore", "ignore", "pipe"],
  });
  /** @type {Error | undefined} */
  let failure;
  let stderr = "";
  child.stderr.on("data", (data) => { stderr = (stderr + data).slice(-2048); });
  const closed = new Promise((resolve) => {
    child.once("error", (error) => { failure = error; });
    child.once("close", resolve);
  });
  const base = "http://127.0.0.1:" + port;
  /** @param {string} route @param {RequestInit} [options] */
  const query = (route, options) => fetch(base + route, { ...options, redirect: "error", signal: AbortSignal.timeout(1500) });
  try {
    let ready = false;
    for (let i = 0; i < 75 && !ready; i++) {
      if (failure) throw failure;
      assert.equal(child.exitCode, null, "Local Moltnet stopped: " + stderr);
      try { ready = (await query("/v1/rooms/bulletin/messages")).ok; } catch {}
      if (!ready) await delay(40);
    }
    assert.ok(ready, "Local Moltnet did not open the declared bulletin room");
    const history = async () => {
      const response = await query("/v1/rooms/bulletin/messages");
      assert.ok(response.ok, "The bulletin must allow public reading");
      return /** @type {{ messages: Message[] }} */ (await response.json()).messages;
    };
    /** @param {string} actor @param {string | undefined} text */
    function post(actor, text) {
      return query("/v1/messages", {
        method: "POST", headers: { authorization: "Bearer " + secret, "content-type": "application/json" },
        body: JSON.stringify({
          id: "press-check-edition", target: { kind: "room", room_id: "bulletin" },
          from: { type: "agent", id: actor, network_id: network }, parts: [{ kind: "text", text }],
        }),
      });
    }
    /** @param {Signal | undefined} signal */
    async function publish(signal) {
      if (!signal) return;
      const response = await post("kit", signal.payload.content);
      assert.ok(response.ok, "Publisher post failed with HTTP " + response.status);
    }
    await publish(stalledEdition);
    const refused = await post("dial", edition.payload.content);
    assert.equal(refused.status, 403, "A reader cannot use the publisher credential to write");
    assert.deepEqual(await history(), []);
    await publish(edition);
    await publish(edition);
    const messages = await history();
    assert.equal(messages.length, 1, "Retrying the same edition must create one bulletin");
    assert.equal(messages[0]?.from.id, "kit");
    assert.equal(messages[0]?.parts[0]?.text, edition.payload.content);
    return {
      network, room: "bulletin", completed_tick: edition.payload.tick,
      refused_sender: "dial", refused_status: refused.status, public_history: messages,
    };
  } finally {
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 1500);
    try { await closed; } finally { clearTimeout(timer); }
  }
}
