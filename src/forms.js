import { suggestCallSign } from "./callsigns.js";
import {
  uid,
  entity,
  entities,
  children,
  descendants,
  COLORS,
  GROUP_TYPES,
  RELATIONS,
  validToolUrl,
  portraitOf,
  traitsOf,
} from "./model.js";
import { actorPortrait, portraitTile } from "./elements.js";
import { drawRobotAvatars, robotFaces } from "./robot-avatars.js";
import { esc as e, icon, drawIcons } from "./visuals.js";

const field = (title, name, value = "", opts = {}) => {
  const req = opts.required ? " required" : "";
  const input = opts.area
    ? `<textarea aria-label="${e(title)}" name="${name}" rows="${opts.rows || 2}"${req}>${e(value)}</textarea>`
    : `<input aria-label="${e(title)}" name="${name}" value="${e(value)}" maxlength="${opts.max || 240}"${req}>`;
  return `<label class="field"><span>${e(title)}</span>${input}</label>`;
};
const select = (title, name, choices, current) =>
  `<label class="field"><span>${e(title)}</span><select aria-label="${e(title)}" name="${name}">${choices.map(([id, label]) => `<option value="${e(id)}" ${id === current ? "selected" : ""}>${e(label)}</option>`).join("")}</select></label>`;
const option = (n) => [n.id, n.name];
export function modal(title, body, submit, onSave, remove) {
  const d = document.querySelector("#dialog");
  if (d.open) d.close();
  d.innerHTML = `<form><header class="form-head"><h2>${e(title)}</h2><button type="button" class="icon-btn cancel" aria-label="Close">${icon("x")}</button></header>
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
      d.querySelector(".form-error").textContent = error.message;
    } finally {
      submitButton.disabled = false;
    }
  };
  d.onclick = (event) => {
    if (event.target === d) {
      const r = d.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) d.close();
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
export function societyForm(s, create, onSave) {
  modal(
    create ? "New society" : "Edit society",
    field("Society name", "name", create ? "" : s.name, { required: true }) +
      field("Description", "description", create ? "" : s.description, { area: true }),
    create ? "Create society" : "Save changes",
    (f) => onSave(named(f), value(f, "description")),
  );
}
export function teamForm(s, t, parent, onSave, remove) {
  const exclude = t ? descendants(s, t.id) : new Set();
  const parents = [["", s.name], ...s.teams.filter((n) => !exclude.has(n.id)).map(option)];
  const reports = t ? children(s, t.id) : [];
  const body =
    field("Group name", "name", t?.name, { required: true }) +
    select(
      "Group type",
      "groupType",
      GROUP_TYPES.map((v) => [v, v]),
      t?.groupType || "Team",
    ) +
    field("Purpose", "description", t?.description, { area: true }) +
    select("Parent group", "parent", parents, (t ? t.parentId : parent) || "") +
    select(
      "Group colour",
      "color",
      COLORS.map((v, i) => [v, ["Lavender", "Apricot", "Mint", "Gold"][i]]),
      t?.color || COLORS[s.teams.length % 4],
    ) +
    (reports.length ? select("Who leads?", "lead", [["", "Peer-led"], ...reports.map(option)], t?.leadId || "") : "") +
    field("Group dynamics", "dynamics", t?.dynamics, { area: true, rows: 3 });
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
        groupType: value(f, "groupType"),
        parentId: value(f, "parent") || null,
        color: value(f, "color"),
        mode: lead ? "hierarchical" : "swarm",
        leadId: lead || null,
        dynamics: value(f, "dynamics"),
      });
    },
    t ? remove : null,
  );
}
function portraitPicker(p) {
  if (robotFaces) {
    return p ? `<div class="form-robot"><span class="avatar">${actorPortrait(p)}</span><span>Agent face</span></div>` : "";
  }
  return `<fieldset class="portrait-picker"><legend>Portrait</legend>${Array.from({ length: 10 }, (_, i) => {
    const index = i - 1,
      title = i ? "Portrait " + i : "Initials";
    return `<label title="${title}"><input type="radio" name="portrait" value="${index}" aria-label="${title}" ${index === (p ? portraitOf(p) : -1) ? "checked" : ""}>${portraitTile(index, p?.name || "Aa")}</label>`;
  }).join("")}</fieldset>`;
}
export function personForm(s, p, parent, onSave, remove, bundles = []) {
  const teamIds = p ? p.teamIds : parent ? [parent] : [];
  const checks = s.teams
    .map(
      (t) =>
        `<label class="choice"><input type="checkbox" name="teams" value="${e(t.id)}" ${teamIds.includes(t.id) ? "checked" : ""}>${e(t.name)}</label>`,
    )
    .join("");
  const tools = p?.tools.map((t) => t.name + " " + t.url).join("\n") || "";
  const existingNames = s.people.map((person) => person.name);
  const initialName = p?.name ?? (robotFaces ? suggestCallSign(existingNames) : "");
  const preview = robotFaces && !p ? { id: uid(initialName) } : p;
  const body =
    field(robotFaces ? "Call sign or name" : "Full name", "name", initialName, { required: true }) +
    (robotFaces ? '<button type="button" class="name-suggestion" data-suggest-name>Suggest a call sign</button>' : "") +
    field("Role", "role", p?.role) +
    portraitPicker(preview) +
    field("Personality traits, separated by commas", "traits", p ? traitsOf(p).join(", ") : "") +
    (checks ? `<fieldset><legend>Groups</legend>${checks}</fieldset>` : "") +
    field("Storyline", "story", p?.story, { area: true }) +
    field("Current goal", "goal", p?.goal, { area: true }) +
    `<details><summary>Agent instructions, tools and memory</summary>${field("Operating instructions", "instructions", p?.instructions, { area: true })}
    ${bundles.length ? select("Use a saved tool bundle", "bundle", [["", "Choose a bundle"], ...bundles.map((b) => [b.name, b.name])], "") : ""}
    ${field("Tool servers, one name and URL per line", "tools", tools, { area: true })}
    ${field("Save these tools as a named bundle", "bundleName", "")}
    ${field("Mneme agent ID", "mneme", p?.mnemeId)}<p class="form-note">Leave blank to use this person’s stable ID.</p></details>`;
  modal(
    p ? "Edit profile" : "New person",
    body,
    p ? "Save profile" : "Create person",
    (f) => {
      const ids = new Set(),
        tools = value(f, "tools")
          .split(/\r?\n/)
          .filter((line) => line.trim())
          .map((line) => {
            const [name, url, ...extra] = line.trim().split(/\s+/);
            if (extra.length || !/^[a-z][a-z0-9_-]*$/.test(name) || ids.has(name) || !validToolUrl(url))
              throw new Error("Use a unique lowercase name and an HTTP or HTTPS URL on each tool line.");
            ids.add(name);
            return { name, url };
          });
      const picked = f.getAll("teams"),
        prior = p?.teamIds || [];
      const teamIds = [...prior.filter((id) => picked.includes(id)), ...picked.filter((id) => !prior.includes(id))];
      const bundleName = value(f, "bundleName");
      if (bundleName && !tools.length) throw new Error("Add a tool before saving a bundle.");
      const name = named(f);
      onSave(
        {
          id: preview?.id || uid(name),
          name,
          role: value(f, "role"),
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
          instructions: value(f, "instructions"),
          mnemeId: value(f, "mneme"),
          tools,
          teamIds,
        },
        bundleName ? { name: bundleName, tools } : null,
      );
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
  const choice = document.querySelector("#dialog select[name=bundle]");
  if (choice)
    choice.onchange = () => {
      const bundle = bundles.find((b) => b.name === choice.value);
      if (bundle)
        document.querySelector("#dialog textarea[name=tools]").value = bundle.tools
          .map((t) => t.name + " " + t.url)
          .join("\n");
    };
}
export function relationForm(s, r, from, onSave, remove, target) {
  const nodes = entities(s).filter((n) => n.id !== s.id);
  if (nodes.length < 2) throw new Error("Add two people or teams to create a relationship.");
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
