// Every resident of the five modern cities has the body their given name leads a reader to expect, in the Detailed look only.
import { afterEach, expect, it } from "vitest";
import { amsterdamSociety, berlinSociety, florenceSociety, newYorkSociety, parisSociety, tokyoSociety } from "../../simulation/cities/index.ts";
import { presentationByName } from "./given-names.ts";
import { liveBodyLooks } from "./live-looks.ts";
import { pinLook } from "./look.ts";

const women = "Anja Anna Aylin Birgit Clara Claudia Emma Franziska Hannah Ingrid Julia Katharina Katrin Laura Lea Lena Leyla Linh Lisa Maja Marie Melanie Mia Nina Petra Sabine Sarah Sophie Ursula".split(" ");
const men = "Andreas Anton Ben Christian Daniel Deniz Elias Emre Felix Florian Helmut Jan Jonas Kemal Lukas Marek Markus Martin Max Minh Moritz Noah Oliver Paul Philipp Sebastian Stefan Thomas Tim Tobias Wolfgang".split(" ");
afterEach(() => pinLook(null));

it("gives each of the sixty of Berlin a presentation that fits their given name", () => {
  pinLook("detailed");
  const { people } = berlinSociety(), looks = liveBodyLooks(berlinSociety()), given = (name: string): string => name.split(" ")[0]!;
  expect(people.map((p) => given(p.name)).sort()).toEqual([...women, ...men].sort());
  for (const p of people) expect(looks.profile!(p.id)?.presents, p.name).toBe(women.includes(given(p.name)) ? "woman" : "man");
});

it("knows every resident of the other modern cities by name", () => {
  pinLook("detailed");
  for (const society of [parisSociety(), amsterdamSociety(), tokyoSociety(), florenceSociety()]) {
    const looks = liveBodyLooks(society), all = society.people.map((p) => looks.profile!(p.id)?.presents);
    expect(society.people.filter((_, i) => !all[i]).map((p) => p.name), society.id).toEqual([]);
    expect(all.filter((p) => p === "woman").length / all.length, society.id).toBeGreaterThan(.4);
    expect(all.filter((p) => p === "man").length / all.length, society.id).toBeGreaterThan(.4);
  }
  expect([presentationByName("paris", "Simone Moreau"), presentationByName("florence", "Simone Conti")]).toEqual(["woman", "man"]);
});

it("leaves the other looks and cities as they are", () => {
  for (const look of ["current", "pixel"] as const) {
    pinLook(look);
    const looks = liveBodyLooks(berlinSociety());
    for (const p of berlinSociety().people) expect(looks.profile!(p.id)).toBeUndefined();
  }
  pinLook("detailed");
  const looks = liveBodyLooks(newYorkSociety());
  for (const p of newYorkSociety().people) expect(looks.profile!(p.id)).toBeUndefined();
});
