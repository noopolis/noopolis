import { describe, expect, it } from "vitest";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "./facade-shader.ts";

/** What the compiler sees of a shader with these defines: its #if blocks resolved, its comments gone. */
function resolved(shader: string, defines: readonly string[]): string {
  const on = (test: string): boolean => test.split("&&").every((part) => {
    const name = /\w+(?=\)?$)/.exec(part.trim())![0];
    return defines.includes(name) !== part.trim().startsWith("!");
  });
  const open: { live: boolean; taken: boolean }[] = [], out: string[] = [];
  for (const line of shader.split("\n")) {
    const [, word, test = ""] = /^\s*#(ifdef|ifndef|if|elif|else|endif)\b\s*(.*)$/.exec(line) ?? [], top = open.at(-1);
    if (word === "endif") open.pop();
    else if (word === "else" || word === "elif") {
      top!.live = !top!.taken && (word === "else" || on(test));
      top!.taken ||= top!.live;
    } else if (word) {
      const live = word === "ifndef" ? !defines.includes(test.trim()) : on(test);
      open.push({ live, taken: live });
    } else if (open.every(({ live }) => live)) out.push(line.replace(/\/\/.*$/, ""));
  }
  expect(open).toEqual([]);
  return out.join("\n");
}

const TYPE = /^(?:bool|int|uint|float|[biu]?vec[234]|mat[234]|sampler\w+)$/;
/** The names of the street fronts, their stucco and the shops that are read where no declaration reaches them. A name is declared
 *  right behind its type, or behind a comma of the same declaration. */
function undeclared(source: string): string[] {
  const scopes: Set<string>[] = [new Set()], lost = new Set<string>();
  let before = "", depth = 0, declaring = -1, parameters: string[] = [];
  for (const [token] of source.matchAll(/\.\s*[A-Za-z_]\w*|[A-Za-z_]\w*|[^\s\w]/g)) {
    if (token === "{") { scopes.push(new Set(parameters)); parameters = []; declaring = -1; }
    else if (token === "}") { scopes.pop(); declaring = -1; }
    else if (token === "(") depth++;
    else if (token === ")") depth--;
    else if (token === ";") { declaring = -1; if (!depth) parameters = []; }
    else if (/^[A-Za-z_]/.test(token)) {
      const typed = TYPE.test(before);
      if (typed) declaring = depth;
      if (/^(?:front|old|shop)[A-Z]/.test(token)) {
        if (typed || (before === "," && declaring === depth)) {
          if (depth) parameters.push(token);
          else scopes.at(-1)!.add(token);
        } else if (!parameters.includes(token) && !scopes.some((scope) => scope.has(token))) lost.add(token);
      }
    }
    before = token;
  }
  return [...lost];
}

describe("the wall shader of every kind of city", () => {
  const cities = [[], ["ANCIENT_ONLY"], ["MODERN_ONLY"]], nights = [[], ["NIGHT_LAMPS"]], roofs = [[], ["BLOCK_ROOFS"]];
  for (const [look, shader] of [["Default and Pixel", facadeFragmentShader], ["Detailed", facadeDetailedFragmentShader]] as const)
    for (const city of cities) for (const night of nights) for (const roof of roofs) {
      const defines = [...city, ...night, ...roof];
      it(`declares each name of the fronts and the shops it reads: ${look}, ${defines.join(" ") || "no defines"}`, () => {
        const source = resolved(shader, defines);
        expect(source).toContain("void main()");
        expect(undeclared(source)).toEqual([]);
      });
    }

  it("is checked by a test that finds a name left behind in a closed block", () => {
    const shader = "bool frontA=false;\n#ifndef ANCIENT_ONLY\nbool frontB=false;\n#endif\nvoid main(){if(frontA){float shopC=1.;}if(frontB)x=shopC;}";
    expect(undeclared(resolved(shader, []))).toEqual(["shopC"]);
    expect(undeclared(resolved(shader, ["ANCIENT_ONLY"]))).toEqual(["frontB", "shopC"]);
    expect(undeclared("void main(){float a=1.,b=frontHood?a:0.,shopD=2.;b=shopD;}")).toEqual(["frontHood"]);
  });
});
