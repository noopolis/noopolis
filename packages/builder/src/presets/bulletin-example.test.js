import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { bulletinFiles, bulletinSociety, mirror, producer, reader } from "./bulletin-example.js";
import { suggestCallSign } from "../core/index.js";
import { robotHardware } from "../robot/index.js";
import { projectFiles } from "../export/index.js";

test("the newsroom preset has call signs and different chassis, displays, antennas and finishes", () => {
  const cast = bulletinSociety.people.filter((p) => p.id !== reader.id);
  assert.deepEqual(
    cast.map((p) => p.name),
    ["Pica-4", "Spool-8", "Relay-3", "Rivet-7", "Prism-2"],
  );
  const designs = cast.map((p) => robotHardware(p.id));
  const distinct = (key) => new Set(designs.map((d) => d[key]));
  assert.deepEqual(distinct("display"), new Set(["optics", "matrix", "signal"]));
  assert.deepEqual(distinct("chassis"), new Set(["standard", "scout", "armoured"]));
  assert.ok(distinct("finish").size >= 4 && distinct("aerial").size >= 3);
  const relations = new Set(bulletinSociety.people.map((p) => p.id).concat(bulletinSociety.teams.map((t) => t.id)));
  for (const r of bulletinSociety.relations) assert.ok(relations.has(r.from) && relations.has(r.to));
});

test("call sign suggestions skip every occupied name, including case variants and additional batches", () => {
  assert.equal(
    suggestCallSign([" pICA-1 ", "Spool-1"], () => 0),
    "Rivet-1",
  );
  const cast = [];
  for (let i = 0; i < 300; i++) cast.push(suggestCallSign(cast, () => 0));
  assert.equal(new Set(cast).size, 300);
});

test("the bulletin example connects a declared publisher to a separate native subscriber", () => {
  const ordinary = projectFiles(bulletinSociety);
  const desk = "teams/local-newsroom/teams/news-desk/Spawnfile";
  assert.equal(parse(ordinary[desk]).networks, undefined);
  const bundle = bulletinFiles();
  const [origin] = parse(bundle[desk]).networks;
  const [room] = origin.rooms;
  assert.equal(origin.server.auth.public_read, true);
  assert.deepEqual(room, {
    id: "bulletin",
    name: "Evening bulletin",
    visibility: "public",
    write_policy: "members",
    members: [producer.id],
  });
  const [attachment] = parse(bundle["agents/" + producer.id + "/Spawnfile"]).surfaces.moltnet;
  assert.equal(attachment.network, origin.id);
  assert.equal(attachment.rooms[room.id].wake, "never");
  const [follow] = parse(bundle["reader/follows.yaml"]).follows;
  assert.deepEqual([follow.remote_network_id, follow.remote_base_url], [origin.id, origin.server.url]);
  assert.deepEqual(follow.rooms, [room.id]);
  assert.equal(follow.visibility, "private");
  assert.equal(mirror, follow.id + "." + room.id);
  assert.equal(origin.server.follows, undefined);
  assert.deepEqual(parse(bundle["board/Simfile"]).world.grants[reader.id], {
    entity: "entity:dial",
    senses: ["sense:stop-board"],
    affordances: [],
  });
  assert.ok(bundle["agents/" + reader.id + "/Spawnfile"]);
  const restored = projectFiles(JSON.parse(bundle["noopolis.json"]).society);
  for (const key of [desk, "reader/follows.yaml", "board/Simfile", "Moltnet"]) assert.equal(restored[key], bundle[key]);
});
