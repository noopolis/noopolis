// A cycle street's field on the road as the orthophoto measured it: cream, with the blue disc and its bicycle ahead and
// the word behind, stretched along the street for who rides toward it.
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { unpackField, type SurveyObject } from "../layout/city-map-survey.ts";
import { measureSign } from "../../../shared/three/index.ts";
import { rgb, type GroundSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { SurveySurface } from "./city-survey-paving.ts";
import { bicycle, text, type Corner, type Piece } from "./city-survey-signs.ts";

const CREAM = rgb("#b3aa99"), DISC = rgb("#2d5078"), WHITE = rgb("#c9c7c0"), WORD = rgb("#837e74");

/** Draws the field into a ground layer at height `y`. */
export function drawCycleField(ground: GroundSink, layer: number, y: number, { at: [x, z], yaw, detail }: SurveyObject): void {
  const [long = 0, wide = 0, discLong = 0, discWide = 0, ahead = 0] = unpackField(detail), c = Math.cos(yaw) / CITY_UNIT, s = Math.sin(yaw) / CITY_UNIT;
  const place = ([v, u]: Corner): Point3 => [x + c * v - s * u, y, z + s * v + c * u];
  const lay = (corners: readonly Corner[], color: Rgb): void => {
    for (let i = 1; i + 1 < corners.length; i++) ground.triangle(layer, place(corners[0]!), place(corners[i]!), place(corners[i + 1]!), color, SurveySurface.paint);
  };
  // A sign's picture brought to this length and width round a middle.
  const stretched = (pieces: readonly Piece[], middle: number, tall: number, broad: number): void => {
    for (const [corners, color] of pieces) lay(corners.map(([v, u]): Corner => [middle + v * tall, u * broad]), color);
  };
  lay([[-long / 2, -wide / 2], [-long / 2, wide / 2], [long / 2, wide / 2], [long / 2, -wide / 2]], CREAM);
  lay(Array.from({ length: 28 }, (_, k): Corner => [ahead + discLong / 2 * Math.sin(k * Math.PI / 14), discWide / 2 * Math.cos(k * Math.PI / 14)]), DISC);
  stretched(bicycle(WHITE), ahead, discLong / .6, discWide / .6);
  const word = "Fahrradstraße", foot = ahead - discLong / 2, room = foot + long / 2;
  if (room > .5) stretched(text(word, -.5, 1, 20, WORD), foot - room / 2, Math.min(.9, room * .62), wide * .86 / measureSign(word));
}
