// The colours the backdrop picks a building's walls and roof from, by city.
import { rgb, type Rgb } from "./city-backdrop-sink.ts";

const palette = (...hexes: string[]): Rgb[] => hexes.map(rgb);
export const BRICKS = palette("#5e2622", "#7a3529", "#4b2d28", "#2a2726", "#6b3a2c", "#843f30", "#3a2c28", "#5a3226", "#4a3530");
export const PLASTER = palette("#ddd3bf", "#cfc3aa", "#e6dfd0", "#c9bca2"), STONE = palette("#b3a891", "#a39780");
export const CHURCH = palette("#4a3f37", "#3b342f", "#57493e"), WORKS = palette("#5c5450", "#6b5c52", "#4f4a47");
export const BOATS = palette("#2c4a3c", "#24384c", "#1f332c", "#3b4c5e", "#4b2a28");
export const STATION = palette("#86463a"), RUIN = palette("#6e6862");
export const SLATES = palette("#363a40", "#4a3833", "#2f353b", "#7a3b2e", "#5a3a30");
export const FLATS = palette("#4a4744", "#55514c", "#3f3d3b"), BOAT_ROOF = palette("#2b2f30", "#3a3330");
export const CHAPA = palette("#c53b28", "#ecb62c", "#358db5", "#5db7a1", "#d15039", "#3b9366", "#d97c39", "#deb47c", "#57a5a9");
export const REVOQUE = palette("#eadcc3", "#d0ad7b", "#e7c89a", "#e8d1b1", "#d2c2a8", "#cba884", "#f6e5c4");
export const FLORENCE_INTONACO = palette("#e1ceae", "#d4be92", "#c8a45c", "#b88f6a", "#c9b99c", "#d9c6a3", "#c4a87d", "#b59d7a");
export const FLORENCE_STONE = palette("#bf8e5f", "#a87e55", "#967251", "#85674c"), FLORENCE_CHURCH = palette("#cfc9b8", "#c2bca9", "#b5ae9a");
export const FLORENCE_STATION = palette("#c49664"), FLORENCE_WORKS = palette("#9a8b78", "#8d7e6c", "#a69885");
export const FLORENCE_TERRACOTTA = palette("#a06e3d", "#935e40", "#885a43", "#7d5544", "#9a6640"), FLORENCE_ROOF_FLAT = palette("#8c5e42", "#966545", "#82563e");
export const PARIS_STONE = palette("#cfc3a5", "#dac8b4", "#c8beaa", "#d4c5ab", "#a69684"), PARIS_PLASTER = palette("#c8beaa", "#cfc3a5", "#d4c5ab", "#bdb39f");
export const PARIS_BRICKS = palette("#b56b4e", "#a45d42", "#c18e5f", "#9c563b");
export const PARIS_CHURCH = palette("#cfc3a5", "#dac8b4", "#a69684"), PARIS_STATION = palette("#cfc3a5", "#d4c5ab");
export const PARIS_WORKS = palette("#a69684", "#8f877b", "#7d8794"), PARIS_BOATS = palette("#203a32", "#4a2528", "#262b30", "#24384c", "#1f332c");
export const PARIS_SLATES = palette("#4c5259", "#4b5159", "#5d6878", "#4f7d73"), PARIS_ZINC = palette("#7d8794", "#5d6878", "#6e747c", "#4c5259");
export const BERLIN_ALTBAU = palette("#e3d8c3", "#d4bf96", "#c69e74", "#d9c6b0", "#b87a68", "#c2c7b8", "#e8e3d8");
export const BERLIN_PLATTEN = palette("#d2d0c8", "#c2c2bc", "#b6b8b5", "#cac6bc"), BERLIN_STONE = palette("#cfc7b4", "#beb5a0", "#d8d1c0", "#b3aa96");
export const BERLIN_CHURCH = palette("#8e4c3b", "#9e5c46", "#c7beaa"), BERLIN_WORKS = palette("#8a857e", "#76726c", "#9c968c"), BERLIN_STATION = palette("#8a959c");
