// The scenery trains of a real-map world at a moment: each track's current departure, run by its timetable
// (city-map-trains.ts) and drawn as the train set the skin dresses its service as. Without a dressed set a
// departure is one plain train pose, drawn as the skin's train model like any other vehicle.
import type { RailService, TrainModel } from "@noopolis/model";
import { materialRgb } from "../../../shared/three/index.ts";
import type { TrafficInstance, TrafficPose } from "../../../shared/three/index.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { hbfTrackOf, hbfTrainOn } from "../layout/berlin-hbf-departures.ts";
import type { RailSettle } from "../layout/berlin-hbf-tracks.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { cityMapLoaded } from "../layout/city-map-data.ts";
import { departureAt, runFront } from "../layout/city-map-trains.ts";
import type { SceneryTrain } from "../layout/street-router-types.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import { hbfTrainSet } from "../three/berlin-hbf-sets.ts";
import { stationRails } from "../three/berlin-hbf-platforms.ts";
import { placeConsist } from "../three/train-consist.ts";
import { setLength, TRAIN_SETS, type TrainSet } from "../three/train-sets.ts";

// The train sets a skin draws each rail service as, taken in turn.
export type TrainDressing = Readonly<Partial<Record<RailService, readonly TrainModel[]>>>;

const INK = materialRgb("#808080");
// A plain train pose stands for a short regional set.
const PLAIN_LENGTH = 6;

/** The set a departure runs as: its service's sets in turn, each track starting at its own place in the turn. */
export function departureModel(dressing: TrainDressing | undefined, train: SceneryTrain, track: number, number: number, service: RailService): TrainModel | undefined {
  const models = dressing?.[service];
  if (!models?.length) return undefined;
  const { services } = train, cycle = services.filter((s) => s === service).length;
  const before = Math.floor(number / services.length) * cycle + services.slice(0, number % services.length).filter((s) => s === service).length;
  return models[(before + track) % models.length];
}

/** A detailed station the trains call at: the tracks it draws, and the set that runs on the track of a train. */
export interface StationTraffic {
  settle: RailSettle;
  model(train: SceneryTrain, service: RailService, model: TrainModel, dressing: TrainDressing): TrainModel;
  set(model: TrainModel): TrainSet;
}

/** The detailed station of a real city's trains, undefined where the map's own rails and sets are drawn. */
export function sceneryStation({ mapCity, mapArea }: Pick<StreetScene, "mapCity" | "mapArea">): StationTraffic | undefined {
  const map = mapCity === "berlin" && cityMapLoaded(mapCity) ? cityMapFor(mapCity, mapArea) : undefined, settle = map && stationRails(map);
  if (!settle) return undefined;
  return {
    settle,
    set: hbfTrainSet,
    model(train, service, model, dressing) {
      const track = hbfTrackOf(map, train), suburban = dressing.sprinter?.[0], regional = dressing.intercity;
      if (!track || !suburban || !regional?.length) return model;
      if (hbfTrainOn(track, service) === "suburban") return suburban;
      return model === suburban ? regional[Number(track) % regional.length]! : model;
    },
  };
}

/** The cars drawn now, as the detailed `station` runs them where one stands, and the plain poses of departures the skin does not dress. */
export function sceneryTraffic(scenery: readonly SceneryTrain[], tick: number, dressing: TrainDressing | undefined, scale: number, station?: StationTraffic):
  { cars: TrafficInstance[]; poses: TrafficPose[] } {
  const cars: TrafficInstance[] = [], poses: TrafficPose[] = [];
  scenery.forEach((train, track) => {
    const { number, service, time } = departureAt(train, tick);
    const listed = departureModel(dressing, train, track, number, service);
    const model = listed && dressing && station ? station.model(train, service, listed, dressing) : listed;
    const set = model && (station?.set(model) ?? TRAIN_SETS[model]);
    const length = set ? setLength(set) / train.unit : PLAIN_LENGTH;
    const front = runFront(train, length, time);
    if (front === null) return;
    if (!set) {
      const middle = front - length / 2, distance = train.reverse ? train.path.length - middle : middle;
      if (distance < 0 || distance > train.path.length) return;
      const pose = train.path.atDistance(distance);
      if ((pose.at[1] ?? GROUND_Y) < GROUND_Y - 0.5) return;
      poses.push({ id: train.id, mode: train.mode, at: [...pose.at], heading: pose.heading + (train.reverse ? Math.PI : 0), scale });
      return;
    }
    for (const car of placeConsist(set, train.path, front, train.reverse, train.unit, train.id + "/" + number, station?.settle)) {
      if ((car.at[1] ?? GROUND_Y) < GROUND_Y - 0.5) continue;
      const turn: [number, number] = [Math.cos(car.heading), Math.sin(car.heading)];
      cars.push({ id: car.id, mode: "train", model: "train", at: car.at, heading: car.heading, turn, scale: 1 / train.unit, step: 0, ink: INK, mesh: car.mesh });
    }
  });
  return { cars, poses };
}
