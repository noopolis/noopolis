import { randomUUID } from "node:crypto";
import { link, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { readContained } from "@noopolis/model/folder";
import { sha256Hex } from "@noopolis/model";
import type { MorningInput } from "@noopolis/builder/society";

/** A separate, private file for each scene, clock, seed and ruleset. Never overwrite a user's file. */
export function morningFile(root:string):Pick<MorningInput,"read"|"keep"> {
  const name=(key:unknown)=>"morning-"+sha256Hex(JSON.stringify(key))+".json";
  return {
    async read(key) {
      const bytes=await readContained(root,name(key),20*1024*1024);
      return bytes && JSON.parse(bytes.toString("utf8"));
    },
    async keep(key,state){
      const file=path.join(root,name(key)), temp=file+"."+randomUUID();
      try {
        await writeFile(temp,JSON.stringify(state)+"\n",{flag:"wx",mode:0o600});
        await link(temp,file);
      } catch(error) {
        const code=(error as NodeJS.ErrnoException).code;
        if (code!=="EEXIST" && code!=="EROFS" && code!=="EACCES") throw error;
        if(code!=="EEXIST") console.warn("Cannot save the morning beside this scene.");
      } finally { await rm(temp,{force:true}); }
    },
  };
}
