// Deterministic, simulation-synced needs, budget and Utility AI decision engine for live agents.
// Tracks energy, hunger, social fulfillment, mood and daily credits from frames, time of day,
// weather, transit waits and venue visits, then scores candidate autonomous desires.
import type { FrameAgent, LiveWeather } from "../../simulation/live/index.ts";

export interface NeedsWeatherInput {
  rain?: number | undefined;
  sun?: number | undefined;
  wet?: number | undefined;
  wind?: number | undefined;
  weather_rain?: number | undefined;
  weather_sun?: number | undefined;
  temperature?: number | undefined;
}

export interface AgentNeedsSnapshot {
  energy: number;
  hunger: number;
  social: number;
  mood: number;
  budget: number;
  dailyAllowance: number;
  earnedToday: number;
  spentToday: number;
}

export interface AgentNeedsState extends AgentNeedsSnapshot {
  workTicks: number;
  mealCooldown: number;
  shopCooldown: number;
  lastTransitKey: string;
  lastDayIndex: number;
}

export type UtilityActionId =
  | "seek_shelter"
  | "eat_meal"
  | "rest_home"
  | "socialize"
  | "earn_credits"
  | "pursue_goal";

export interface UtilityDecision {
  id: UtilityActionId;
  score: number;
  label: string;
  desire: string;
  thought: string;
  urgency: "low" | "medium" | "high";
}

export interface UtilityEvaluation {
  top: UtilityDecision;
  candidates: UtilityDecision[];
}

export interface AgentNeedsContext {
  minute: number;
  weather?: LiveWeather | NeedsWeatherInput | undefined;
  agent?: FrameAgent | undefined;
  placeId?: string | undefined;
  placeLabel?: string | undefined;
  nearbyCount: number;
  waitTicks: number;
  waitingTransit: boolean;
  inTransit: boolean;
  mode: string;
}

export interface NeedsStepResult {
  state: AgentNeedsState;
  exposedToRain: boolean;
  budgetDelta: number;
  budgetReason?: string | undefined;
  mealSatisfied: boolean;
}

const HOME_RE = /\b(home|house|apt|apartment|flat|dorm|residence|cottage|villa|quarter|bedroom|loft)\b/i;
const FOOD_RE = /\b(cafe|coffee|restaurant|diner|bistro|bakery|canteen|lunch|kitchen|food|bar|pub|deli|tea|eatery)\b/i;
const CAFE_RE = /\b(cafe|coffee|bakery|tea|deli)\b/i;
const SHOP_RE = /\b(mall|shop|store|market|boutique|plaza)\b/i;
const SOCIAL_VENUE_RE = /\b(cafe|coffee|restaurant|diner|bistro|bar|pub|mall|plaza|park|lounge|club|square)\b/i;
const WORK_RE = /\b(newsroom|office|studio|desk|lab|hq|headquarters|clinic|station|editorial|press|bureau|workshop|factory|tower|agency|hall|bank|court)\b/i;
const SHELTERED_MODE_RE = /\b(car|bus|train|subway|tram|van|taxi)\b/i;

const clamp = (value: number, min = 0, max = 100): number => Math.max(min, Math.min(max, value));
const round1 = (value: number): number => Math.round(value * 10) / 10;

function seedHash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createAgentNeedsState(
  personId: string,
  minute = 540,
  overrides?: Partial<AgentNeedsSnapshot>,
): AgentNeedsState {
  const hash = seedHash(personId);
  const offset = (shift: number, span: number): number => ((hash >>> shift) % span) - Math.floor(span / 2);
  const hour = ((minute % 1440) + 1440) % 1440 / 60;
  const morningEnergy = hour >= 6 && hour <= 11 ? 82 : hour > 11 && hour <= 18 ? 68 : 54;
  const timeHunger = hour >= 11.5 && hour <= 14 ? 52 : hour >= 17.5 && hour <= 20.5 ? 58 : 28;
  const dailyAllowance = 50;

  return {
    energy: clamp(overrides?.energy ?? morningEnergy + offset(0, 14)),
    hunger: clamp(overrides?.hunger ?? timeHunger + offset(5, 16)),
    social: clamp(overrides?.social ?? 64 + offset(10, 18)),
    mood: clamp(overrides?.mood ?? 72 + offset(15, 14)),
    budget: Math.max(0, overrides?.budget ?? dailyAllowance + offset(20, 24)),
    dailyAllowance: overrides?.dailyAllowance ?? dailyAllowance,
    earnedToday: overrides?.earnedToday ?? 0,
    spentToday: overrides?.spentToday ?? 0,
    workTicks: 0,
    mealCooldown: 0,
    shopCooldown: 0,
    lastTransitKey: "",
    lastDayIndex: Math.floor(minute / 1440),
  };
}

export function resolveWeatherSignals(weather?: LiveWeather | NeedsWeatherInput): {
  rain: number;
  sun: number;
  temperature: number;
} {
  if (!weather) return { rain: 0, sun: 0.6, temperature: 20 };
  const input = weather as NeedsWeatherInput;
  const rain = clamp(input.weather_rain ?? input.rain ?? 0, 0, 1);
  const sun = clamp(input.weather_sun ?? input.sun ?? Math.max(0, 1 - rain), 0, 1);
  const temperature = typeof input.temperature === "number" && Number.isFinite(input.temperature)
    ? input.temperature
    : 20 - rain * 6 + sun * 4;
  return { rain, sun, temperature };
}

export function isExposedToRain(ctx: AgentNeedsContext): boolean {
  const { rain } = resolveWeatherSignals(ctx.weather);
  if (rain < 0.25) return false;
  if (ctx.waitingTransit) return true;
  if (ctx.inTransit && !SHELTERED_MODE_RE.test(ctx.mode)) return true;
  return false;
}

function classifyPlace(placeId?: string, placeLabel?: string): {
  isHome: boolean;
  isFood: boolean;
  isCafe: boolean;
  isShop: boolean;
  isSocialVenue: boolean;
  isWork: boolean;
} {
  const text = `${placeId ?? ""} ${placeLabel ?? ""}`;
  const isHome = HOME_RE.test(text);
  const isFood = FOOD_RE.test(text);
  const isCafe = CAFE_RE.test(text);
  const isShop = SHOP_RE.test(text);
  const isSocialVenue = SOCIAL_VENUE_RE.test(text);
  const isWork = !isHome && !isFood && !isShop && (WORK_RE.test(text) || text.trim().length > 0);
  return { isHome, isFood, isCafe, isShop, isSocialVenue, isWork };
}

export function stepAgentNeeds(prev: AgentNeedsState, ctx: AgentNeedsContext): NeedsStepResult {
  const next: AgentNeedsState = { ...prev };
  const dayIndex = Math.floor(ctx.minute / 1440);
  if (dayIndex > next.lastDayIndex) {
    next.lastDayIndex = dayIndex;
    next.budget = round1(next.budget + next.dailyAllowance);
    next.earnedToday = 0;
    next.spentToday = 0;
  }

  if (next.mealCooldown > 0) next.mealCooldown -= 1;
  if (next.shopCooldown > 0) next.shopCooldown -= 1;

  const { rain, sun, temperature } = resolveWeatherSignals(ctx.weather);
  const exposed = isExposedToRain(ctx);
  const place = classifyPlace(ctx.placeId, ctx.placeLabel);
  const minuteOfDay = ((ctx.minute % 1440) + 1440) % 1440;
  const isNight = minuteOfDay < 420 || minuteOfDay >= 1320;
  const isMealWindow =
    (minuteOfDay >= 420 && minuteOfDay <= 540) ||
    (minuteOfDay >= 690 && minuteOfDay <= 840) ||
    (minuteOfDay >= 1080 && minuteOfDay <= 1230);
  const commuting = ctx.inTransit || ctx.waitingTransit;

  let budgetDelta = 0;
  let budgetReason: string | undefined;
  let mealSatisfied = false;

  // 1. Energy: drains while working/commuting, recharges at home/sleeping.
  if (!commuting && place.isHome) {
    next.energy = clamp(round1(next.energy + (isNight ? 4.5 : 2.5)));
  } else if (!commuting && place.isCafe) {
    next.energy = clamp(round1(next.energy + 0.8));
  } else if (commuting) {
    const activeWalk = /walk|cycle|bicycle/i.test(ctx.mode);
    const drain = activeWalk ? 2.0 : exposed ? 2.2 : 1.5;
    next.energy = clamp(round1(next.energy - drain));
  } else {
    next.energy = clamp(round1(next.energy - 0.9));
  }

  // 2. Hunger: rises over time, satisfied at home kitchen / restaurant / cafe / mall.
  const hungerRise = isMealWindow ? 1.5 : commuting ? 1.3 : 1.0;
  next.hunger = clamp(round1(next.hunger + hungerRise));

  if (!commuting && place.isHome && next.hunger >= 30) {
    next.hunger = clamp(round1(next.hunger - 18));
    if (next.mealCooldown === 0) {
      next.mealCooldown = 5;
      mealSatisfied = true;
    }
  } else if (!commuting && !place.isHome && (place.isFood || place.isShop) && next.hunger >= 25) {
    const cost = place.isCafe ? 6 : 12;
    if (next.mealCooldown === 0 && next.budget >= cost) {
      next.budget = round1(next.budget - cost);
      next.spentToday = round1(next.spentToday + cost);
      budgetDelta -= cost;
      budgetReason = place.isCafe ? "Coffee & snack" : "Meal";
      next.mealCooldown = 6;
      next.hunger = clamp(round1(next.hunger - 26));
      mealSatisfied = true;
    } else if (next.mealCooldown > 0) {
      next.hunger = clamp(round1(next.hunger - 10));
    }
  }

  // 3. Social: rises around colleagues/family/venues, drops when alone.
  if (ctx.nearbyCount > 0 || (!commuting && place.isSocialVenue)) {
    const gain = 1.6 + Math.min(ctx.nearbyCount, 3) * 0.9;
    next.social = clamp(round1(next.social + gain));
  } else {
    const drop = !commuting && place.isHome && isNight ? 0.3 : 0.9;
    next.social = clamp(round1(next.social - drop));
  }

  // 4. Budget: transit fare on paid transit boarding, shopping at mall, work shift earnings.
  const paidTransit = /^(bus|train|subway|tram)$/i.test(ctx.mode) && ctx.inTransit && Boolean(ctx.agent?.to);
  if (paidTransit) {
    const tripKey = `${ctx.agent?.from ?? ""}>${ctx.agent?.to ?? ""}:${ctx.mode}`;
    if (tripKey !== next.lastTransitKey) {
      next.lastTransitKey = tripKey;
      const fare = 3;
      if (next.budget >= fare) {
        next.budget = round1(next.budget - fare);
        next.spentToday = round1(next.spentToday + fare);
        budgetDelta -= fare;
        budgetReason = budgetReason ? `${budgetReason}, transit fare` : "Transit fare";
      }
    }
  } else if (!commuting) {
    next.lastTransitKey = "";
  }

  if (!commuting && place.isShop && !mealSatisfied && next.shopCooldown === 0 && next.budget >= 20) {
    const spend = 10;
    next.budget = round1(next.budget - spend);
    next.spentToday = round1(next.spentToday + spend);
    budgetDelta -= spend;
    budgetReason = budgetReason ? `${budgetReason}, shopping` : "Shopping";
    next.shopCooldown = 10;
  }

  if (!commuting && place.isWork && !isNight) {
    next.workTicks += 1;
    if (next.workTicks % 3 === 0) {
      const wage = 4;
      next.budget = round1(next.budget + wage);
      next.earnedToday = round1(next.earnedToday + wage);
      budgetDelta += wage;
      budgetReason = "Work shift";
    }
  }

  // 5. Mood: reacts to rain exposure, sun/temperature, fatigue, hunger, social and transit delays.
  let moodDelta = 0;
  if (exposed) moodDelta -= 5.5 + rain * 3.0;
  else if (sun >= 0.5 && rain < 0.1) moodDelta += 1.2;

  if (temperature < 4 || temperature > 33) moodDelta -= 0.9;
  if (ctx.waitTicks >= 3) moodDelta -= 2.0;
  if (next.energy < 30) moodDelta -= 2.2;
  else if (next.energy > 70) moodDelta += 0.6;

  if (next.hunger > 70) moodDelta -= 2.0;
  else if (next.hunger < 30) moodDelta += 0.5;

  if (next.social < 30) moodDelta -= 1.4;
  else if (next.social > 65) moodDelta += 0.7;

  if (mealSatisfied) moodDelta += 4.5;
  if (moodDelta === 0) moodDelta = next.mood < 68 ? 0.4 : -0.2;

  next.mood = clamp(round1(next.mood + moodDelta));

  return {
    state: next,
    exposedToRain: exposed,
    budgetDelta: round1(budgetDelta),
    budgetReason,
    mealSatisfied,
  };
}

function mealName(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  if (m < 660) return "breakfast";
  if (m < 960) return "lunch";
  return "dinner";
}

export function evaluateAgentUtility(
  needs: AgentNeedsSnapshot,
  ctx: {
    minute: number;
    exposedToRain: boolean;
    rain: number;
    waitingTransit: boolean;
    nearbyCount: number;
    goal?: string | undefined;
    role?: string | undefined;
  },
): UtilityEvaluation {
  const energyPct = Math.round(needs.energy);
  const hungerPct = Math.round(needs.hunger);
  const socialPct = Math.round(needs.social);
  const budgetCr = Math.round(needs.budget);
  const minuteOfDay = ((ctx.minute % 1440) + 1440) % 1440;
  const lateEvening = minuteOfDay >= 1260 || minuteOfDay < 360;
  const meal = mealName(ctx.minute);

  const candidates: UtilityDecision[] = [];

  // Seek indoor shelter when caught in rain.
  const shelterScore = ctx.exposedToRain
    ? clamp(round1(62 + ctx.rain * 32 + (ctx.waitingTransit ? 8 : 0)))
    : 0;
  candidates.push({
    id: "seek_shelter",
    score: shelterScore,
    label: "Shelter",
    desire: "Seeking indoor shelter (caught in rain)",
    thought: "Caught out in the rain. Getting indoors before this drains my mood.",
    urgency: shelterScore >= 75 ? "high" : shelterScore >= 50 ? "medium" : "low",
  });

  // Eat meal when hunger rises.
  const hungerScore = hungerPct >= 45
    ? clamp(round1((hungerPct - 35) * 1.45))
    : round1(hungerPct * 0.4);
  const canBuyMeal = budgetCr >= 12;
  candidates.push({
    id: "eat_meal",
    score: hungerScore,
    label: "Meal",
    desire: canBuyMeal
      ? `Grabbing ${meal} (hunger ${hungerPct}%, ${budgetCr} cr)`
      : `Heading home to eat (hunger ${hungerPct}%, ${budgetCr} cr)`,
    thought: canBuyMeal
      ? `Hunger is at ${hungerPct}% and I have ${budgetCr} cr. Time to grab ${meal}.`
      : `Hunger is at ${hungerPct}%, but with ${budgetCr} cr left I should eat at home.`,
    urgency: hungerScore >= 70 ? "high" : hungerScore >= 45 ? "medium" : "low",
  });

  // Rest at home when energy drops.
  const restBase = energyPct <= 50 ? (55 - energyPct) * 1.75 : (100 - energyPct) * 0.25;
  const restScore = clamp(round1(restBase + (lateEvening && energyPct < 65 ? 18 : 0)));
  candidates.push({
    id: "rest_home",
    score: restScore,
    label: "Rest",
    desire: `Heading home to rest (energy ${energyPct}%)`,
    thought: `Energy is down to ${energyPct}%. I need to head home and recharge.`,
    urgency: restScore >= 70 ? "high" : restScore >= 45 ? "medium" : "low",
  });

  // Socialize when social fulfillment is low.
  const socialScore = socialPct <= 48 && ctx.nearbyCount === 0
    ? clamp(round1((55 - socialPct) * 1.45))
    : round1(Math.max(0, 40 - socialPct) * 0.6);
  candidates.push({
    id: "socialize",
    score: socialScore,
    label: "Social",
    desire: `Meeting a colleague (social ${socialPct}%)`,
    thought: `Social battery is at ${socialPct}%. Catching up with someone would help.`,
    urgency: socialScore >= 65 ? "high" : socialScore >= 45 ? "medium" : "low",
  });

  // Earn credits when daily budget runs low during work hours.
  const daytime = minuteOfDay >= 480 && minuteOfDay <= 1140;
  const budgetScore = budgetCr <= 15 && daytime
    ? clamp(round1(52 + (15 - budgetCr) * 2.1))
    : 12;
  candidates.push({
    id: "earn_credits",
    score: budgetScore,
    label: "Budget",
    desire: `Picking up shift work (budget ${budgetCr} cr)`,
    thought: `Down to ${budgetCr} cr. Putting in shift time to rebuild my daily allowance.`,
    urgency: budgetScore >= 68 ? "high" : budgetScore >= 48 ? "medium" : "low",
  });

  // Pursue assigned role/goal when core needs are stable.
  const goalText = ctx.goal || ctx.role || "Carry out assigned role";
  const goalScore = clamp(round1(54 + (needs.mood - 50) * 0.14 + (needs.energy - 50) * 0.1));
  candidates.push({
    id: "pursue_goal",
    score: goalScore,
    label: "Goal",
    desire: goalText,
    thought: ctx.goal ? `Needs are steady. Staying focused on: ${ctx.goal}` : "Steady pace, staying on top of the shift.",
    urgency: "low",
  });

  candidates.sort((a, b) => b.score - a.score);
  return {
    top: candidates[0]!,
    candidates,
  };
}
