import { readdir, readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadHeadFile } from "./files-browser.ts";

const own = ["jumper-beige-home", "jumper-beige-home-small", "jumper-white-home", "jumper-white-home-small", "man-b-middle", "man-b-near", "woman-a-middle", "woman-a-near"];
const folder = new URL("./files/", import.meta.url);

afterEach(() => { vi.unstubAllGlobals(); });

describe("head files a page carries", () => {
  it("asks for the eight files of the two people at home and for no other file that lies beside them", async () => {
    const asked: string[] = [];
    vi.stubGlobal("location", { href: "http://localhost/" });
    vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return new Response(new Uint8Array([1])); });
    const there = (await readdir(folder)).filter((name) => name.endsWith(".bin")).map((name) => name.slice(0, -4));
    expect(there).toEqual(expect.arrayContaining(own));
    const loaded: string[] = [];
    for (const name of there) if (await loadHeadFile(name)) loaded.push(name);
    expect(loaded.sort()).toEqual(own);
    expect(asked).toHaveLength(own.length);
  });
  it("names its files, so a new file in the folder never joins a build by itself", async () => {
    const source = await readFile(new URL("./files-browser.ts", import.meta.url), "utf8"), globs = [...source.matchAll(/import\.meta\.glob[^(]*\(([^)]*)\)/g)].map((m) => m[1]!);
    expect(globs).toHaveLength(1);
    expect(globs[0]).not.toContain("*");
  });
});
