import { mountCity } from "./city-view.js";
import { mountBuilding } from "./building-view.js";
import { orbit } from "./orbit.js";

export const sceneViews = { city: mountCity, building: mountBuilding, summit: mountBuilding, hierarchy: orbit };
