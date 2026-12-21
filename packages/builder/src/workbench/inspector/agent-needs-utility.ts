// Utility AI decision scoring for an agent's current body vitals and situational context.

export interface UtilityNeedsInput {
  energy: number;
  hunger: number;
  social: number;
  mood: number;
  budget?: number | undefined;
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

export interface UtilityContext {
  minute: number;
  exposedToRain: boolean;
  rain: number;
  waitingTransit: boolean;
  nearbyCount: number;
  goal?: string | undefined;
  role?: string | undefined;
}

const clamp = (value: number, min = 0, max = 100): number => Math.max(min, Math.min(max, value));
const round1 = (value: number): number => Math.round(value * 10) / 10;

function mealName(minute: number): string {
  const m = ((minute % 1440) + 1440) % 1440;
  return m < 660 ? "breakfast" : m < 960 ? "lunch" : "dinner";
}

export function evaluateAgentUtility(needs: UtilityNeedsInput, ctx: UtilityContext): UtilityEvaluation {
  const energyPct = Math.round(needs.energy);
  const hungerPct = Math.round(needs.hunger);
  const socialPct = Math.round(needs.social);
  const hasBudget = needs.budget !== undefined;
  const budgetCr = hasBudget ? Math.round(needs.budget ?? 0) : 0;
  const minuteOfDay = ((ctx.minute % 1440) + 1440) % 1440;
  const lateEvening = minuteOfDay >= 1260 || minuteOfDay < 360;
  const meal = mealName(ctx.minute);
  const candidates: UtilityDecision[] = [];

  const shelterScore = ctx.exposedToRain ? clamp(round1(62 + ctx.rain * 32 + (ctx.waitingTransit ? 8 : 0))) : 0;
  candidates.push({
    id: "seek_shelter",
    score: shelterScore,
    label: "Shelter",
    desire: "Seeking indoor shelter (caught in rain)",
    thought: "Caught out in the rain. Getting indoors before this drains my mood.",
    urgency: shelterScore >= 75 ? "high" : shelterScore >= 50 ? "medium" : "low",
  });

  const hungerScore = hungerPct >= 45 ? clamp(round1((hungerPct - 35) * 1.45)) : round1(hungerPct * 0.4);
  const canBuyMeal = !hasBudget || budgetCr >= 12;
  candidates.push({
    id: "eat_meal",
    score: hungerScore,
    label: "Meal",
    desire: !hasBudget
      ? `Having ${meal} (hunger ${hungerPct}%)`
      : canBuyMeal
        ? `Grabbing ${meal} (hunger ${hungerPct}%, ${budgetCr} cr)`
        : `Eating at home (hunger ${hungerPct}%, ${budgetCr} cr)`,
    thought: !hasBudget
      ? `Hunger is at ${hungerPct}%. Time for ${meal}.`
      : canBuyMeal
        ? `Hunger is at ${hungerPct}% and I have ${budgetCr} cr. Time to grab ${meal}.`
        : `Hunger is at ${hungerPct}%, and with ${budgetCr} cr left eating at home makes sense.`,
    urgency: hungerScore >= 70 ? "high" : hungerScore >= 45 ? "medium" : "low",
  });

  const restBase = energyPct <= 50 ? (55 - energyPct) * 1.75 : (100 - energyPct) * 0.25;
  const restScore = clamp(round1(restBase + (lateEvening && energyPct < 65 ? 18 : 0)));
  candidates.push({
    id: "rest_home",
    score: restScore,
    label: "Rest",
    desire: `Resting to recharge (energy ${energyPct}%)`,
    thought: `Energy is down to ${energyPct}%. I need to rest and recharge.`,
    urgency: restScore >= 70 ? "high" : restScore >= 45 ? "medium" : "low",
  });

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

  if (hasBudget) {
    const daytime = minuteOfDay >= 480 && minuteOfDay <= 1140;
    const budgetScore = budgetCr <= 15 && daytime ? clamp(round1(52 + (15 - budgetCr) * 2.1)) : 12;
    candidates.push({
      id: "earn_credits",
      score: budgetScore,
      label: "Budget",
      desire: `Picking up shift work (budget ${budgetCr} cr)`,
      thought: `Down to ${budgetCr} cr. Putting in shift time to rebuild my daily allowance.`,
      urgency: budgetScore >= 68 ? "high" : budgetScore >= 48 ? "medium" : "low",
    });
  }

  const goalText = ctx.goal || (ctx.role ? "Do their work as " + ctx.role : "Get through the day");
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
  return { top: candidates[0]!, candidates };
}
