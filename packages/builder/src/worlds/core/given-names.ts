// Whether a reader expects a woman or a man of a given name, for the residents of the cities whose people the
// library dresses. Only the Detailed look asks (live-looks.ts), for agents whose profile does not say.
import type { Presentation } from "./live-presentation.ts";

const women = `Anja Anna Aylin Birgit Clara Claudia Emma Franziska Hannah Ingrid Julia Katharina Katrin Laura Lea Lena Leyla Linh Lisa Maja Marie Melanie Mia Nina
  Petra Sabine Sarah Sophie Ursula Amelie Aoi Aurelie Awa Beatriz Camille Celine Chloe Claire Colette Genevieve Helene Ines Isabelle Jeanne Jiwon Julie Leila Lina
  Lucie Madeleine Maelle Manon Margaux Nadia Noemie Odette Salome Samira Simone Sora Suzanne Aaltje Abena Aiko Ana Anneke Elena Esther Fatima Femke Fenna Giulia
  Greet Inés Johanna Lieke Lotte Lucía Margriet Marloes Mei Miriam Noor Roos Sanne Selin Sofia Tess Yara Yuki Aya Ayako Chika Eri Fumiko Haruka Hina Keiko Mayumi
  Megumi Mika Mina Naomi Noriko Reina Risa Sachiko Sakura Satomi Tomoko Yoshiko Yuko Yuna Alessia Beatrice Bianca Camilla Caterina Chiara Francesca Giorgia Greta
  Ilaria Lucia Martina Michela Paola Rosa Sara Silvia Teresa Valentina Kleoboule Syra Lysistrate Doris Melitta Phainarete Archippe Aristomache Thratta Myrrhine
  Kallisto Philoumene Klea Nausikaa Glykera Aspasia Phryne Diotima`;
const men = `Andreas Anton Ben Christian Daniel Deniz Elias Emre Felix Florian Helmut Jan Jonas Kemal Lukas Marek Markus Martin Max Minh Moritz Noah Oliver Paul Philipp
  Sebastian Stefan Thomas Tim Tobias Wolfgang Amine Antoine Arthur Bastien Bernard Etienne Gabriel Gaston Henri Hugo Jacques Julien Karim Kenji Leo Lucas Marc
  Mateus Mathieu Mathis Moussa Nicolas Olivier Ren Romain Sebastien Theo Tiago Valentin Yanis Youssef Bas Bram Cornelis Daan David Eli Gerrit Haruto Hendrik Jesse
  Jip Joost Kees Koen Kofi Kwame Li Luca Maarten Marco Pieter Rafael Ruben Ruud Sem Thijs Tomás Wim Akira Daichi Futoshi Goro Hideo Hiroshi Jun Kaito Kazuki Kazuo
  Kenshin Koji Makoto Masaru Noboru Osamu Riku Ryo Shigeru Shinji Sota Takashi Taro Tetsuo Toshio Yuta Alessandro Andrea Antonio Carlo Davide Edoardo Emanuele
  Federico Filippo Franco Gabriele Giovanni Leonardo Lorenzo Matteo Nicolò Pietro Roberto Stefano Tommaso Vittorio Kallias Kleinias Euthyphro Ktesias Philon
  Agathon Ion Kriton Damon Krito-son Pasion Phormion Chares Sosias Lykon Manes Nikias Chairephon Kephalos Polemarchos Praxias Dromon Strepsiades Pheidippides
  Nikosthenes Makron Xanthias Toxaris Skythes Anacharsis Timotheos Euphiletos`;

const cities: ReadonlySet<string> = new Set(["berlin", "paris", "amsterdam", "tokyo", "florence", "athens"]);
let known: ReadonlyMap<string, Presentation> | undefined;

/** How somebody called `name` presents in a city; undefined for a name or a city not known here. */
export function presentationByName(city: string | undefined, name: string): Presentation | undefined {
  if (!city || !cities.has(city)) return undefined;
  known ??= new Map([...women.split(/\s+/).map((n) => [n, "woman"] as const), ...men.split(/\s+/).map((n) => [n, "man"] as const)]);
  const given = name.split(" ")[0]!;
  return city === "florence" && given === "Simone" ? "man" : known.get(given); // A woman in Paris.
}
