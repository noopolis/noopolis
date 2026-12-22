// The main-line sets as the detailed Berlin Hauptbahnhof draws them: rounded cabs, and the inner steps an ICE has at
// its doors above a 76 cm platform. Lengths, doors and floors stay those of the skin's own sets.
import type { TrainModel } from "@noopolis/model";
import { TRAIN_SETS, type TrainSet } from "./train-sets.ts";

const rounded = (model: TrainModel, middles = model + "-rounded"): TrainSet => ({ ...TRAIN_SETS[model], model: model + "-rounded", middles });

const STATION_SETS: Partial<Record<TrainModel, TrainSet>> = {
  "db-ice-3neo": rounded("db-ice-3neo"),
  "db-twindexx": rounded("db-twindexx", "db-twindexx"),
  "odeg-desiro-hc": rounded("odeg-desiro-hc", "odeg-desiro-hc"),
};

/** The set a train of a skin's model runs as in the station. */
export const hbfTrainSet = (model: TrainModel): TrainSet => STATION_SETS[model] ?? TRAIN_SETS[model];
