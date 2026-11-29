import { skinChoices, chosenSkin } from "./scene-kind.js";
import { architectureKits, sceneArchitecture } from "./architecture-kits.js";
import { bindSkinPreview } from "./skin-preview.js";
import { bindAgentSettings, memorySettings, readAgentSettings, runtimes, runtimeName } from "./agent-settings.js";
import { promptPreview } from "./spawnfile.js";
import { mapSymbols } from "./orbit-scope.js";
import { householdRole, isHousehold } from "./city-layout.js";
import { suggestCallSign } from "./callsigns.js";
import {
  uid,
  entity,
  entities,
  children,
  descendants,
  COLORS,
  GROUP_TYPES,
  BUILDING_USES,
  RELATIONS,
  portraitOf,
  traitsOf,
} from "./model.js";
import { actorPortrait, portraitTile } from "./elements.js";
import { drawRobotAvatars, robotFaces } from "./robot-avatars.js";
import { esc as e, icon, drawIcons } from "./visuals.js";

export const field = (title, name, value = "", opts = {}) => {
  const req = opts.required ? " required" : "";
  const input = opts.area
    ? `<textarea aria-label="${e(title)}" name="${name}" rows="${opts.rows || 2}"${req}>${e(value)}</textarea>`
    : `<input aria-label="${e(title)}" name="${name}" value="${e(value)}" maxlength="${opts.max || 240}"${req}>`;
  return `<label class="field"><span>${e(title)}</span>${input}</label>`;
};
export const select = (title, name, choices, current) =>
  `<label class="field"><span>${e(title)}</span><select aria-label="${e(title)}" name="${name}">${choices.map(([id, label]) => `<option value="${e(id)}" ${id === current ? "selected" : ""}>${e(label)}</option>`).join("")}</select></label>`;
const option = (n) => [n.id, n.name];
export function modal(title, body, submit, onSave, remove) {
  const d = document.querySelector("#dialog");
  if (d.open) d.close();
  d.setAttribute("aria-labelledby", "form-title");
  d.innerHTML = `<form><header class="form-head"><h2 id="form-title">${e(title)}</h2><button type="button" class="icon-btn cancel" aria-label="Close">${icon("x")}</button></header>
    <div class="form-body">${body}<p class="form-error" role="alert"></p></div>
    <footer class="form-foot">${remove ? '<button type="button" class="danger">' + icon("trash") + "Remove</button>" : ""}<button type="button" class="button quiet cancel">Cancel</button>
      <button type="submit" class="button ink">${e(submit)}</button></footer></form>`;
  for (const b of d.querySelectorAll(".cancel")) b.onclick = () => d.close();
  if (remove) d.querySelector(".danger").onclick = () => remove();
  d.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const submitButton = event.currentTarget.querySelector('[type="submit"]');
    const fd = new FormData(event.currentTarget);
    try {
      submitButton.disabled = true;
      await onSave(fd);
      if (d.open && d.contains(submitButton)) d.close();
    } catch (error) {
      if (d.open && d.contains(submitButton)) d.querySelector(".form-error").textContent = error.message;
    } finally {
      submitButton.disabled = false;
    }
  };
  d.onclick = (event) => {
    if (event.target === d) {
      const r = d.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
        d.close();
    }
  };
  d.showModal();
  drawIcons(d);
  drawRobotAvatars(d);
  (d.querySelector("input:not([type=checkbox]),textarea,select") || d.querySelector('[type="submit"]')).focus();
}
const value = (f, key) => String(f.get(key) || "").trim();
const named = (f) => {
  const name = value(f, "name");
  if (!name) throw new Error("Enter a name.");
  return name;
};
function promptField(file, name, existing, generated = "") {
  return field(file, name, existing ?? generated, { area: true, rows: 7 });
}
function promptValue(f, key, old, generated = "") {
  const raw = String(f.get(key) ?? "");
  if (raw === (old ?? generated).replace(/\r\n?/g, "\n")) return old;
  return raw;
}
function architectureField(value, nested) {
  const fallback = nested ? "Inherit from parent" : "Skin default";
  return select("City architecture", "cityArchitecture", [["", fallback], ...Object.entries(architectureKits)], value || "");
}
export function societyForm(s, onSave) {
  const generated = promptPreview(s, s.id);
  modal(
    "Edit society",
    field("Society name", "name", s.name, { required: true }) +
      field("Description", "description", s.description, { area: true }) +
      select("Visual skin", "sceneRenderer", skinChoices, chosenSkin(s) || "") +
      architectureField(s.cityArchitecture, false) +
      select("City landscape", "cityLandscape", [["canal", "Canal and bridges"], ["park", "Park and promenade"]], s.cityLandscape || "canal") +
      promptField("TEAM.md", "prompt", s.prompt, generated),
    "Save changes",
    (f) => onSave(named(f), value(f, "description"), promptValue(f, "prompt", s.prompt, generated), value(f, "cityLandscape"), value(f, "sceneRenderer"), value(f, "cityArchitecture") || undefined),
  );
  bindSkinPreview(document.querySelector("#dialog form").elements.sceneRenderer);
}
export function teamForm(s, t, parent, onSave, remove) {
  const exclude = t ? descendants(s, t.id) : new Set();
  const projectRoot = !!t && t.id === s.rootGroupId;
  const parents = [...(s.rootGroupId ? [] : [["", s.name]]), ...s.teams.filter((n) => !exclude.has(n.id)).map(option)];
  const generated = t ? promptPreview(s, t.id) : "";
  const reports = t ? children(s, t.id) : [];
  const districts = s.teams.filter((g) => g.id !== t?.id && (g.groupType === "Circle" || g.mapSymbol === "district" || g.id === t?.cityDistrict));
  const body =
    field("Group name", "name", t?.name, { required: true }) +
    (projectRoot
      ? ""
      : select(
          "Group type",
          "groupType",
          GROUP_TYPES.map((v) => [v, v]),
          t?.groupType || "Team",
        )) +
    field("Purpose", "description", t?.description, { area: true }) +
    select("Visual skin", "sceneRenderer", skinChoices, t ? chosenSkin(s, t) || "" : "") +
    architectureField(projectRoot ? s.cityArchitecture ?? t.cityArchitecture : t?.cityArchitecture, !projectRoot) +
    select("3D landmark", "mapSymbol", [["", "Automatic"], ...Object.entries(mapSymbols)], t?.mapSymbol || "") +
    select("Workplace building", "buildingUse", [["", "Automatic"], ...Object.entries(BUILDING_USES)], t?.buildingUse || "") +
    (districts.length ? select("City district", "cityDistrict", [["", "Automatic"], ...districts.map(option)], t?.cityDistrict || "") : "") +
    (projectRoot ? "" : select("Parent group", "parent", parents, (t ? t.parentId : parent) || s.rootGroupId || "")) +
    select(
      "Group colour",
      "color",
      COLORS.map((v, i) => [v, ["Lavender", "Apricot", "Mint", "Gold"][i]]),
      t?.color || COLORS[s.teams.length % 4],
    ) +
    (reports.length ? select("Who leads?", "lead", [["", "Peer-led"], ...reports.map(option)], t?.leadId || "") : "") +
    field("Group dynamics", "dynamics", t?.dynamics, { area: true, rows: 3 }) +
    promptField("TEAM.md", "prompt", t?.prompt, generated);
  modal(
    t ? "Edit group" : "New group",
    body,
    t ? "Save group" : "Create group",
    (f) => {
      const name = named(f),
        lead = value(f, "lead");
      onSave({
        id: t?.id || uid(name),
        name,
        description: value(f, "description"),
        groupType: projectRoot ? t.groupType : value(f, "groupType"),
        mapSymbol: value(f, "mapSymbol") || undefined,
        buildingUse: value(f, "buildingUse") || undefined,
        cityDistrict: value(f, "cityDistrict") || undefined,
        cityArchitecture: value(f, "cityArchitecture") || undefined,
        parentId: projectRoot ? null : value(f, "parent") || s.rootGroupId || null,
        color: value(f, "color"),
        mode: lead ? "hierarchical" : "swarm",
        leadId: lead || null,
        dynamics: value(f, "dynamics"),
        prompt: promptValue(f, "prompt", t?.prompt, generated),
      }, value(f, "sceneRenderer"));
    },
    t && !projectRoot ? remove : null,
  );
  const form = document.querySelector("#dialog form");
  const parentGroup = s.teams.find(group => group.id === (t ? t.parentId : parent));
  bindSkinPreview(form.elements.sceneRenderer, projectRoot ? undefined : sceneArchitecture(s, parentGroup || s));
  const buildingField = form.elements.buildingUse.closest("label");
  function showBuildingUse() {
    const landmark = form.elements.mapSymbol.value;
    const group = form.elements.groupType?.value || t?.groupType;
    buildingField.hidden = landmark ? landmark !== "office" : !["Organization", "Team"].includes(group);
  }
  form.addEventListener("change", showBuildingUse);
  showBuildingUse();
}
function portraitPicker(p) {
  if (robotFaces) {
    return p
      ? `<div class="form-robot"><span class="avatar">${actorPortrait(p)}</span><span>Agent face</span></div>`
      : "";
  }
  return `<fieldset class="portrait-picker"><legend>Portrait</legend>${Array.from({ length: 10 }, (_, i) => {
    const index = i - 1,
      title = i ? "Portrait " + i : "Initials";
    return `<label title="${title}"><input type="radio" name="portrait" value="${index}" aria-label="${title}" ${index === (p ? portraitOf(p) : -1) ? "checked" : ""}>${portraitTile(index, p?.name || "Aa")}</label>`;
  }).join("")}</fieldset>`;
}
export function personForm(s, p, parent, onSave, remove, options = {}) {
  const teamIds = p?.teamIds || (parent ? [parent] : []);
  const teams = s?.teams || [];
  const checks = teams
    .map(
      (t) =>
        `<label class="choice"><input type="checkbox" name="teams" value="${e(t.id)}" ${teamIds.includes(t.id) ? "checked" : ""}>${e(t.name)}</label>`,
    )
    .join("");
  const generated = p && s ? promptPreview(s, p.id) : p?.instructions || "";
  const memory = memorySettings(p);
  const runtimeChoices = runtimes.map(([id, name, extra]) => [id, name + (extra ? " · adapter required" : "")]);
  if (!runtimeChoices.some(([id]) => id === runtimeName(p))) runtimeChoices.push([runtimeName(p), runtimeName(p)]);
  const existingNames = options.names || s.people.map((person) => person.name);
  const initialName = p?.name ?? (robotFaces ? suggestCallSign(existingNames) : "");
  const preview = robotFaces && !p ? { id: uid(initialName) } : p;
  const body =
    (!s && robotFaces ? portraitPicker(preview) : "") +
    field(robotFaces ? "Call sign or name" : "Full name", "name", initialName, { required: true }) +
    (robotFaces ? '<button type="button" class="name-suggestion" data-suggest-name>Suggest a call sign</button>' : "") +
    field("Role", "role", p?.role) +
    (teams.some(isHousehold) ? select("Household role", "householdRole", [["adult", "Adult"], ["child", "Child"]], householdRole(p, s.relations)) : "") +
    select("Runtime", "runtime", runtimeChoices, runtimeName(p)) +
    field("Speaking lines (one per round)", "lines",
      p?.runtime?.options?.lines?.join("\n") || "", { area: true, rows: 4 }) +
    '<p class="setting-note" data-runtime-note>Export saves this target. Compiling it requires a compatible Spawnfile adapter.</p>' +
    '<fieldset class="agent-memory"><legend>Private memory</legend>' +
    '<label class="choice"><input type="checkbox" name="memory" ' +
    (memory.enabled ? "checked" : "") +
    ">Use Mneme memory</label>" +
    '<label class="choice"><input type="checkbox" name="dreams" ' +
    (memory.dreams ? "checked" : "") +
    ">Dream on a schedule</label>" +
    field("Dream interval", "interval", memory.interval) +
    '<p class="setting-note" data-dream-note>The Spawnfile records this schedule. Automatic dream jobs currently require OpenClaw or PicoClaw.</p></fieldset>' +
    promptField("AGENTS.md", "prompt", p?.prompt, generated) +
    '<details class="profile-details"><summary>Voice and story</summary>' +
    promptField("SOUL.md", "soul", p?.soul) +
    promptField("MEMORY.md", "seed", p?.seed) +
    (s || !robotFaces ? portraitPicker(preview) : "") +
    field("Personality traits, separated by commas", "traits", p ? traitsOf(p).join(", ") : "") +
    field("Storyline", "story", p?.story, { area: true }) +
    field("Current goal", "goal", p?.goal, { area: true }) +
    "</details>" +
    (checks ? `<fieldset><legend>Groups</legend>${checks}</fieldset>` : "");
  modal(
    options.title || (p ? "Edit profile" : "New agent"),
    body,
    options.submit || (p ? "Save profile" : "Create agent"),
    (f) => {
      const picked = f.getAll("teams"),
        prior = p?.teamIds || [];
      const teamIds = [...prior.filter((id) => picked.includes(id)), ...picked.filter((id) => !prior.includes(id))];
      if (s?.rootGroupId && !teamIds.length) teamIds.push(s.rootGroupId);
      const name = named(f);
      return onSave({
        id: preview?.id || uid(name),
        name,
        role: value(f, "role"),
        householdRole: value(f, "householdRole") || p?.householdRole,
        portrait: f.has("portrait") ? Number(f.get("portrait")) : p ? portraitOf(p) : -1,
        traits: [
          ...new Set(
            value(f, "traits")
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        ],
        story: value(f, "story"),
        goal: value(f, "goal"),
        instructions: p?.instructions || "",
        tools: p?.tools || [],
        prompt: promptValue(f, "prompt", p?.prompt, generated),
        soul: promptValue(f, "soul", p?.soul),
        seed: promptValue(f, "seed", p?.seed),
        ...readAgentSettings(f, p),
        teamIds,
      }, f);
    },
    p ? remove : null,
  );
  const suggest = document.querySelector("#dialog [data-suggest-name]");
  if (suggest)
    suggest.onclick = () => {
      const name = document.querySelector("#dialog [name=name]");
      name.value = suggestCallSign([...existingNames, name.value]);
      name.focus();
    };
  bindAgentSettings(document.querySelector("#dialog form"));
}
export function relationForm(s, r, from, onSave, remove, target) {
  const nodes = entities(s).filter((n) => n.id !== s.id);
  if (nodes.length < 2) throw new Error("Add two agents or teams to create a relationship.");
  const origin = r?.from || nodes.find((n) => n.id === from)?.id || nodes[0].id,
    to = r?.to || nodes.find((n) => n.id === target && n.id !== origin)?.id || nodes.find((n) => n.id !== origin).id;
  const body =
    select("From", "from", nodes.map(option), origin) +
    `<label class="field"><span>Relationship</span><input aria-label="Relationship" name="type" list="relation-types" value="${e(r?.type || "Consults")}" required><datalist id="relation-types">${RELATIONS.map((v) => "<option>" + e(v) + "</option>").join("")}</datalist></label>` +
    select("To", "to", nodes.map(option), to) +
    field("Context", "note", r?.note, { area: true });
  modal(
    r ? "Edit relationship" : "New relationship",
    body,
    r ? "Save relationship" : "Create relationship",
    (f) => {
      const from = value(f, "from"),
        to = value(f, "to"),
        type = value(f, "type");
      if (from === to || !type) throw new Error("Choose two different people or teams and name the relationship.");
      onSave({ id: r?.id || uid("tie"), from, to, type, note: value(f, "note") });
    },
    r ? remove : null,
  );
}
export function confirmChange(title, description, label, done) {
  modal(title, "<p>" + e(description) + "</p>", label, done);
}
