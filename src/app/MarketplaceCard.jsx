import { AppLink } from "./AppLink.jsx";
import * as React from "react";
import { Portrait } from "./Portrait.jsx";
import { assetKinds, isProfileAsset } from "../catalog.js";
import { count, groupIcon } from "../elements.js";
import { templateType } from "../projects.js";
import { bulletinUrl } from "../routes.js";
import { societyPreview } from "../society-preview.js";
import { Action, Icon } from "./Controls.jsx";

function Preview({ item, root }) {
  if (item.societyPreset)
    return (
      <div
        className="preset-preview society-card-preview"
        dangerouslySetInnerHTML={{ __html: societyPreview(item.societyPreset) }}
      />
    );
  const teams = item.teams.filter((t) => t.parentId === root.id);
  if (teams.length)
    return (
      <div className="preset-preview tree-preview" aria-label="Subgroups">
        <i className={"tree-root " + root.color}>
          <Icon name={groupIcon(root)} />
        </i>
        <div className="tree-branches">
          {teams.slice(0, 3).map((t) => (
            <span key={t.id} className={"tree-branch " + t.color}>
              <i>
                <Icon name={groupIcon(t)} />
              </i>
              <b>{t.name}</b>
            </span>
          ))}
        </div>
      </div>
    );
  return (
    <div className="preset-preview cast-preview">
      {item.people.slice(0, 4).map((p) => (
        <span key={p.id} title={p.name + " · " + p.role}>
          <i className={"mini-face" + (p.id === root.leadId ? " lead" : "")}>
            <Portrait agent={p} />
          </i>
          <b>{p.name.split(/\s+/)[0]}</b>
        </span>
      ))}
      {item.people.length > 4 && <small>+{item.people.length - 4}</small>}
    </div>
  );
}

function TemplateCard({ item, tab, project }) {
  const root = item.teams.find((t) => t.id === item.root);
  const kind = templateType(item);
  const roles = new Map();
  for (const p of item.people) roles.set(p.role || "Member", (roles.get(p.role || "Member") || 0) + 1);
  const counts = [
    item.teams.length > 1 && count(item.teams.length - 1, "subgroup"),
    count(item.people.length, "agent"),
    count(item.relations.length, "tie"),
  ].filter(Boolean);
  return (
    <article className={"preset-card " + root.color} draggable data-preset={item.id} aria-label={item.name}>
      <Preview item={item} root={root} />
      <div className="preset-info">
        <div className="preset-name">
          <h3>{item.name}</h3>
          {tab === "saved" && (
            <Action
              action="remove-template"
              id={item.id}
              label={"Remove " + item.name + " from saved presets"}
              icon="x"
              only
            />
          )}
        </div>
        {root.description && <p>{root.description}</p>}
        <div className="preset-counts">{counts.join(" · ")}</div>
        <details>
          <summary>Roles and dynamics</summary>
          {roles.size > 0 && <p>{[...roles].map(([r, n]) => (n > 1 ? n + " × " : "") + r).join(" · ")}</p>}
          {root.dynamics && <p>{root.dynamics}</p>}
        </details>
        {item.id === "preset-local-newsroom" && (
          <AppLink className="preset-bulletin" href={bulletinUrl()}>
            Explore bulletin distribution <Icon name="arrow" />
          </AppLink>
        )}
        {project && kind !== "society" && (
          <Action
            action="use-template"
            id={item.id}
            label="Add to canvas"
            icon="plus"
            className="button preset-add"
          />
        )}
        {(!project || kind === "society" || item.marketplaceSlug) && (
          <Action
            action="start-template"
            id={item.id}
            label={"Create " + kind}
            icon="plus"
            className={"button " + (project && kind !== "society" ? "outline" : "preset-add")}
          />
        )}
      </div>
    </article>
  );
}

export function MarketCard({ item, tab, project }) {
  if (item.kind) {
    const symbol = isProfileAsset(item)
      ? item.kind === "memory"
        ? "memory"
        : "person"
      : item.kind === "server"
        ? "code"
        : "layers";
    return (
      <article className="preset-card asset-card" draggable data-asset={item.id}>
        <div className="asset-mark">
          <Icon name={symbol} />
          <span>{assetKinds[item.kind]}</span>
        </div>
        <div className="preset-info">
          <h3>{item.name}</h3>
          <p>{item.description}</p>
          <div className="asset-actions">
            {project && (
              <Action
                action="assign-asset"
                id={item.id}
                label="Add to…"
                icon="plus"
                className="button preset-add"
              />
            )}
            <Action action="configure-asset" id={item.id} label={"Edit " + item.name} icon="settings" only />
          </div>
        </div>
      </article>
    );
  }
  if (tab !== "skins" && tab !== "simulation")
    return <TemplateCard item={item} tab={tab} project={project} />;
  const skin = tab === "skins";
  return (
    <article className="preset-card">
      <div className="preset-info">
        <h3>
          {skin && <Icon name={item.icon} />} {item.name}
        </h3>
        <p>{item.description}</p>
        {project && (
          <Action
            action={skin ? "apply-skin" : "world-package"}
            id={item.id}
            label={skin ? "Apply skin" : "Add to simulation"}
            icon={skin ? "layers" : "plus"}
            className="button preset-add"
          />
        )}
      </div>
    </article>
  );
}
