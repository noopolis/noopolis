import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect,test } from "vitest";
import { worldCode, worldSources } from "./society-world-code.ts";
import { morningWorldCode as current } from "../src/simulation/live/index.ts";
import { morningKey, readMorning, sealMorning } from "./personal-morning.ts";
import type { SocietyOptions } from "./society-options.ts";

test("the same numbered rules with different world code cannot reuse a saved morning",()=>{
  expect(current).toBe(worldCode(worldSources));
  const root=mkdtempSync(join(tmpdir(),"morning-code-"));
  try {
    const file=join(root,"world.ts");
    const options={agents:[],seed:"day"} as unknown as SocietyOptions;
    const input={project:{id:"scene"} as never,startMinute:660};
    writeFileSync(file,"export const rate=1;");
    const old=morningKey(options,input,worldCode([root]));
    const saved=sealMorning(old,[]);
    expect(readMorning(saved,old,[])).toEqual(saved);
    writeFileSync(file,"export const rate=2;");
    const changed=morningKey(options,input,worldCode([root]));
    expect(changed.rule).toBe(old.rule);
    expect(changed.input).not.toBe(old.input);
    expect(readMorning(saved,changed,[])).toBeUndefined();
  } finally { rmSync(root,{recursive:true,force:true}); }
});
