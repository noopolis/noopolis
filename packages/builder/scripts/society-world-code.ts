import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { writePayload } from "./write-payload.ts";

// Both the worker and the CLI import this one generated value. Only source
// contents and relative paths count, never build time or checkout location.
const builder=path.resolve(import.meta.dirname,"..");
export const worldSources = [
  "scripts", "src/simulation/live", "src/simulation/world", "src/worlds/contract", "src/worlds/core",
  "../model/src/bundles", "../model/src/behavior", "../model/src/population", "../model/src/project", "../model/src/world",
].map(dir=>path.resolve(builder,dir));
export const worldFile=path.resolve(builder,"src/simulation/live/morning-world.json");

export function worldCode(sources:readonly string[]) {
  const hash=createHash("sha256");
  for(const [index,root] of sources.entries()) {
    for(const rel of readdirSync(root,{recursive:true,encoding:"utf8"}).sort()) {
      if(!/\.[cm]?[jt]s$/.test(rel) && !rel.endsWith("-payload.json")) continue;
      if(/\.(test|spec)\./.test(rel)) continue;
      if(root===worldSources[0] && !/^(?:society-|personal-|chat-|mind-|in-world)/.test(rel)) continue;
      const bytes=readFileSync(path.join(root,rel));
      hash.update(JSON.stringify([index,rel.split(path.sep).join("/"),bytes.length])).update(bytes);
    }
  }
  return hash.digest("hex");
}

export async function writeWorldCode() {
  const value=JSON.stringify(worldCode(worldSources))+"\n";
  if(existsSync(worldFile) && readFileSync(worldFile,"utf8")===value) return false;
  await writePayload(pathToFileURL(worldFile),value);
  return true;
}
