// @ts-check
// Single deterministic noopolis-world dynamics provider (`simfile.dynamics-provider.v1`).
// Pure mechanics only: never wakes agents, never stores dialogue transcripts in state, and uses only seeded PRNG.
const SPACING = 2;
const S = /** @type {const} */ ({
  susceptible: "susceptible", exposed: "exposed", symptomatic: "symptomatic",
  severe: "severe", treated: "treated", recovered: "recovered",
});

/** @param {string} text */
const hashSeed = (text) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h || 1;
};
/** @param {number} state */
const nextRand = (state) => {
  const s = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { state: s, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
};
/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** @param {unknown} v */
const num = (v, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
/** @param {unknown} v */
const str = (v) => (typeof v === "string" ? v : "");
/** @param {string} addr */
const idOf = (addr) => (addr.includes(":") ? addr.slice(addr.indexOf(":") + 1) : addr);
/** @param {number} v */
const round2 = (v) => Math.round(v * 100) / 100;

/** @param {unknown} raw */
const readNumMap = (raw) => {
  /** @type {Record<string, number>} */
  const out = {};
  if (isRecord(raw)) for (const [k, v] of Object.entries(raw).sort()) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  return out;
};
/** @param {unknown} raw */
const readNestedStrMap = (raw) => {
  /** @type {Record<string, Record<string, string>>} */
  const out = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw).sort()) {
    if (!isRecord(v)) continue;
    /** @type {Record<string, string>} */
    const row = {};
    for (const [sk, sv] of Object.entries(v).sort()) if (typeof sv === "string") row[sk] = sv;
    out[k] = row;
  }
  return out;
};
/** @param {unknown} raw */
const readNestedNumMap = (raw) => {
  /** @type {Record<string, Record<string, number>>} */
  const out = {};
  if (!isRecord(raw)) return out;
  for (const [k, v] of Object.entries(raw).sort()) {
    if (!isRecord(v)) continue;
    /** @type {Record<string, number>} */
    const row = {};
    for (const [sk, sv] of Object.entries(v).sort()) if (typeof sv === "number" && Number.isFinite(sv) && sv >= 0) row[sk] = sv;
    out[k] = row;
  }
  return out;
};
/** @param {unknown} raw */
const readContagion = (raw) => (!isRecord(raw) ? null : {
  baseSpreadPerMinute: Math.max(0, num(raw.baseSpreadPerMinute, 0.008)),
  incubationMinutes: Math.max(1, num(raw.incubationMinutes, 60)),
  prodromeMinutes: Math.max(1, num(raw.prodromeMinutes, 60)),
  recoveryMinutes: Math.max(1, num(raw.recoveryMinutes, 1440)),
  severeChance: Math.min(1, Math.max(0, num(raw.severeChance, 0.4))),
  treatedFactor: Math.min(1, Math.max(0, num(raw.treatedFactor, 0.1))),
});

/** @returns {import("simfile/dynamics").DynamicsProvider} */
export const createDynamicsProvider = () => {
  let elapsedSeconds = 0;
  /** @type {string[]} */
  let participants = [];
  let richMode = false;
  let rngState = 1;
  /** @type {string[]} */
  let writes = [];
  /** @type {Record<string, number>} */
  let accounts = {};
  /** @type {Record<string, Record<string, string>>} */
  let clothing = {};
  /** @type {Record<string, Record<string, number>>} */
  let items = {};
  /** @type {Record<string, { stage: string; nextAt: number; treated: boolean; severe: boolean }>} */
  let health = {};
  /** @type {ReturnType<typeof readContagion>} */
  let contagion = null;
  let paymentCount = 0;
  let paymentVolume = 0;
  let wageCount = 0;
  let wageVolume = 0;

  const draw = () => {
    const r = nextRand(rngState);
    rngState = r.state;
    return r.value;
  };
  /** @param {string} actor @param {string} kind @param {import("simfile/dynamics").DynamicsJsonObject} payload @param {number[]} causes @returns {import("simfile/dynamics").DynamicsEventDraft} */
  const makeEvent = (actor, kind, payload, causes) => ({
    cause_action_sequences: causes, kind, payload, source: `object:${actor}`, target: `entity:${actor}`,
  });
  /** @param {string} id */
  const ensureHealth = (id) => (health[id] ??= { stage: S.susceptible, nextAt: -1, treated: false, severe: false });

  /** @returns {Record<string, number> | undefined} */
  const computeVariables = () => {
    if (!writes.length) return undefined;
    let active = 0, severe = 0, treated = 0, recovered = 0;
    for (const e of Object.values(health)) {
      if (e.stage === S.exposed || e.stage === S.symptomatic || e.stage === S.severe || e.stage === S.treated) active += 1;
      if (e.stage === S.severe) severe += 1;
      if (e.treated || e.stage === S.treated) treated += 1;
      if (e.stage === S.recovered) recovered += 1;
    }
    /** @type {Record<string, number>} */
    const avail = {
      active_cases: active, severe_cases: severe, treated_cases: treated, recovered_cases: recovered,
      total_payments: paymentCount, total_payment_volume: round2(paymentVolume),
      total_wages: wageCount, total_wage_volume: round2(wageVolume),
    };
    /** @type {Record<string, number>} */
    const out = {};
    for (const k of writes) if (avail[k] !== undefined) out[k] = avail[k];
    return Object.keys(out).length ? out : undefined;
  };

  return {
    api_version: "simfile.dynamics-provider.v1",
    id: "noopolis-world",
    integration: { model: "noopolis-world" },
    state_schema_version: "noopolis-world.v1",
    version: "1.1.0",
    initialize(context) {
      const cfg = isRecord(context.config) ? context.config : {};
      participants = Array.isArray(cfg.participants) ? cfg.participants.filter((id) => typeof id === "string") : [];
      elapsedSeconds = 0;
      rngState = hashSeed(`${str(context.seed) || "default"}:noopolis-world`);
      writes = Array.isArray(cfg.writes) ? cfg.writes.filter((k) => typeof k === "string").sort() : [];
      accounts = readNumMap(cfg.accounts);
      clothing = readNestedStrMap(cfg.clothing);
      items = readNestedNumMap(cfg.items);
      health = {};
      contagion = readContagion(cfg.contagion);
      if (contagion && isRecord(cfg.contagion)) {
        for (const id of participants) ensureHealth(id);
        const initial = Array.isArray(cfg.contagion.initialInfected) ? cfg.contagion.initialInfected.filter((x) => typeof x === "string") : [];
        for (const id of initial.sort()) health[id] = { stage: S.symptomatic, nextAt: contagion.prodromeMinutes * 60, treated: false, severe: false };
      }
      paymentCount = 0; paymentVolume = 0; wageCount = 0; wageVolume = 0;
      richMode = Boolean(writes.length || Object.keys(accounts).length || Object.keys(clothing).length || Object.keys(items).length || contagion);
    },
    observe(request) {
      const vars = computeVariables() ?? {};
      return {
        channels: request.sense_addresses.map((sense) => ({
          components: { elapsed_seconds: elapsedSeconds, participants: participants.length, ...vars },
          sense_address: sense, subject_address: "object:world",
        })),
      };
    },
    restore(snapshot) {
      if (!isRecord(snapshot) || typeof snapshot.elapsed_seconds !== "number" || !Array.isArray(snapshot.participants)) {
        throw new TypeError("noopolis world snapshot is invalid");
      }
      elapsedSeconds = snapshot.elapsed_seconds;
      participants = snapshot.participants.filter((id) => typeof id === "string");
      richMode = snapshot.rich_mode === true;
      if (!richMode) {
        rngState = 1; writes = []; accounts = {}; clothing = {}; items = {}; health = {}; contagion = null;
        paymentCount = 0; paymentVolume = 0; wageCount = 0; wageVolume = 0;
        return;
      }
      rngState = num(snapshot.rng_state, 1) >>> 0;
      writes = Array.isArray(snapshot.writes) ? snapshot.writes.filter((k) => typeof k === "string") : [];
      accounts = readNumMap(snapshot.accounts);
      clothing = readNestedStrMap(snapshot.clothing);
      items = readNestedNumMap(snapshot.items);
      health = {};
      if (isRecord(snapshot.health)) {
        for (const [k, v] of Object.entries(snapshot.health)) {
          health[k] = isRecord(v)
            ? { stage: str(v.stage) || S.susceptible, nextAt: num(v.nextAt, -1), treated: v.treated === true, severe: v.severe === true }
            : { stage: S.susceptible, nextAt: -1, treated: false, severe: false };
        }
      }
      contagion = readContagion(snapshot.contagion);
      paymentCount = num(snapshot.payment_count, 0); paymentVolume = num(snapshot.payment_volume, 0);
      wageCount = num(snapshot.wage_count, 0); wageVolume = num(snapshot.wage_volume, 0);
    },
    snapshot() {
      /** @type {import("simfile/dynamics").DynamicsJsonObject} */
      const out = richMode ? {
        accounts: { ...accounts },
        clothing: Object.fromEntries(Object.entries(clothing).sort().map(([k, v]) => [k, { ...v }])),
        contagion: contagion ? { ...contagion } : null,
        elapsed_seconds: elapsedSeconds,
        health: Object.fromEntries(Object.entries(health).sort().map(([k, v]) => [k, { ...v }])),
        items: Object.fromEntries(Object.entries(items).sort().map(([k, v]) => [k, { ...v }])),
        participants: [...participants],
        payment_count: paymentCount, payment_volume: paymentVolume, rich_mode: true, rng_state: rngState,
        wage_count: wageCount, wage_volume: wageVolume, writes: [...writes],
      } : { elapsed_seconds: elapsedSeconds, participants: [...participants] };
      return out;
    },
    spatial() {
      const half = Math.max(participants.length, 1) * SPACING;
      return {
        bounds: { max: [half, 2], min: [-half, -2] },
        objects: participants.map((id, i) => ({
          id: `object:${id}`, position: [i * SPACING - (participants.length - 1) * SPACING / 2, 0], velocity: [0, 0],
        })),
      };
    },
    step(input) {
      elapsedSeconds += input.dt_seconds;
      /** @type {import("simfile/dynamics").DynamicsEventDraft[]} */
      const events = [];
      /** @type {import("simfile/dynamics").DynamicsActionResolution[]} */
      const actionResults = [];

      for (const action of input.actions) {
        const params = isRecord(action.input) ? action.input : {};
        const actor = idOf(action.actor);
        if (action.action === "payment:transfer" || action.action === "wage:pay") {
          richMode = true;
          const requestedFrom = str(params.from);
          const from = requestedFrom ? idOf(requestedFrom) : actor;
          const to = idOf(str(params.to)), amount = num(params.amount, 0);
          if (from !== actor) {
            actionResults.push({ accepted: false, code: "unauthorized_debit", sequence: action.sequence });
            continue;
          }
          if (!to || amount <= 0 || (accounts[from] ?? 0) < amount) {
            actionResults.push({ accepted: false, code: "insufficient_funds", sequence: action.sequence });
            continue;
          }
          accounts[from] = round2((accounts[from] ?? 0) - amount);
          accounts[to] = round2((accounts[to] ?? 0) + amount);
          const place = str(params.place);
          /** @type {import("simfile/dynamics").DynamicsJsonObject} */
          const payload = place ? { from, to, amount, place } : { from, to, amount };
          if (action.action === "wage:pay") {
            wageCount += 1; wageVolume = round2(wageVolume + amount);
            events.push(makeEvent(to, "economy.wage", payload, [action.sequence]));
          } else {
            paymentCount += 1; paymentVolume = round2(paymentVolume + amount);
            events.push(makeEvent(from, "economy.payment", payload, [action.sequence]));
          }
          actionResults.push({ accepted: true, sequence: action.sequence });
        } else if (action.action === "clothing:dress") {
          richMode = true;
          const slot = str(params.slot) || "outerwear", garment = str(params.garment);
          if (!garment) { actionResults.push({ accepted: false, code: "invalid_garment", sequence: action.sequence }); continue; }
          clothing[actor] = { ...(clothing[actor] ?? {}), [slot]: garment };
          events.push(makeEvent(actor, "clothing.changed", { actor, slot, garment }, [action.sequence]));
          actionResults.push({ accepted: true, sequence: action.sequence });
        } else if (action.action === "item:transfer") {
          richMode = true;
          const to = str(params.to), item = str(params.item), qty = Math.max(1, Math.floor(num(params.qty, 1)));
          const held = items[actor]?.[item] ?? 0;
          if (!to || !item || held < qty) { actionResults.push({ accepted: false, code: "missing_item", sequence: action.sequence }); continue; }
          items[actor] = { ...(items[actor] ?? {}), [item]: held - qty };
          items[to] = { ...(items[to] ?? {}), [item]: (items[to]?.[item] ?? 0) + qty };
          events.push(makeEvent(actor, "item.transferred", { from: actor, to, item, qty }, [action.sequence]));
          actionResults.push({ accepted: true, sequence: action.sequence });
        } else if (action.action.startsWith("health:")) {
          richMode = true;
          const patient = str(params.patient) || actor, st = ensureHealth(patient);
          if (action.action === "health:infect") {
            st.stage = S.exposed; st.nextAt = elapsedSeconds + (contagion?.incubationMinutes ?? 60) * 60;
            events.push(makeEvent(patient, "health.infected", { patient, source: str(params.source) || "external" }, [action.sequence]));
          } else if (action.action === "health:severe") {
            st.stage = S.severe; st.severe = true; st.nextAt = elapsedSeconds + (contagion?.recoveryMinutes ?? 1440) * 60;
            const place = str(params.place);
            events.push(makeEvent(patient, "health.severe", place ? { patient, place } : { patient }, [action.sequence]));
          } else if (action.action === "health:dispatch") {
            events.push(makeEvent(patient, "health.dispatched", { patient, responder: actor }, [action.sequence]));
          } else if (action.action === "health:treat") {
            st.stage = S.treated; st.treated = true;
            events.push(makeEvent(patient, "health.treated", { patient, responder: actor }, [action.sequence]));
          } else if (action.action === "health:recover") {
            st.stage = S.recovered; st.severe = false; st.nextAt = -1;
            events.push(makeEvent(patient, "health.recovered", { patient }, [action.sequence]));
          } else {
            actionResults.push({ accepted: false, code: "no_actions_in_noopolis_world", sequence: action.sequence });
            continue;
          }
          actionResults.push({ accepted: true, sequence: action.sequence });
        } else {
          actionResults.push({ accepted: false, code: "no_actions_in_noopolis_world", sequence: action.sequence });
        }
      }

      if (contagion) {
        const dtMin = input.dt_seconds / 60, occupancy = input.world_context?.occupancy ?? {};
        for (const placeId of Object.keys(occupancy).sort()) {
          const occupants = [...(occupancy[placeId] ?? [])].sort();
          const carriers = occupants.filter((id) => {
            const st = health[id]?.stage;
            return st === S.symptomatic || st === S.severe || st === S.treated;
          });
          if (!carriers.length) continue;
          for (const targetId of occupants) {
            const targetState = ensureHealth(targetId);
            if (targetState.stage !== S.susceptible) continue;
            for (const carrierId of carriers) {
              const p = Math.min(1, contagion.baseSpreadPerMinute * dtMin * (health[carrierId]?.treated ? contagion.treatedFactor : 1));
              if (draw() < p) {
                targetState.stage = S.exposed;
                targetState.nextAt = elapsedSeconds + contagion.incubationMinutes * 60;
                events.push(makeEvent(targetId, "health.infected", { patient: targetId, source: carrierId, place: placeId }, []));
                break;
              }
            }
          }
        }
        for (const id of Object.keys(health).sort()) {
          const st = health[id];
          if (!st || st.nextAt < 0 || elapsedSeconds < st.nextAt) continue;
          if (st.stage === S.exposed) {
            st.stage = S.symptomatic; st.nextAt = elapsedSeconds + contagion.prodromeMinutes * 60;
            events.push(makeEvent(id, "health.symptomatic", { patient: id }, []));
          } else if (st.stage === S.symptomatic) {
            if (draw() < contagion.severeChance) {
              st.stage = S.severe; st.severe = true; st.nextAt = elapsedSeconds + contagion.recoveryMinutes * 60;
              events.push(makeEvent(id, "health.severe", { patient: id }, []));
            } else {
              st.stage = S.recovered; st.nextAt = -1;
              events.push(makeEvent(id, "health.recovered", { patient: id }, []));
            }
          } else if (st.stage === S.severe || st.stage === S.treated) {
            st.stage = S.recovered; st.severe = false; st.nextAt = -1;
            events.push(makeEvent(id, "health.recovered", { patient: id }, []));
          }
        }
      }

      const variableUpdates = computeVariables();
      return { action_results: actionResults, events, tick: input.tick, ...(variableUpdates ? { variable_updates: variableUpdates } : {}) };
    },
  };
};
