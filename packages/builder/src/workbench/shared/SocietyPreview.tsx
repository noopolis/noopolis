import * as React from "react";
import { absolute, bounds, buildScene, type CanvasBox, type Society } from "@noopolis/model";
import { count } from "../../ui/index.ts";

// A small diagram of a society's real groups, agents and ties, drawn from its canvas layout.
export function SocietyPreview({ society: s }: { society: Society }): React.JSX.Element {
  const scene = buildScene(s);
  const box = bounds(scene);
  const scale = Math.min(108 / box.w, 70 / box.h);
  const x = (n: number): number => Number((60 + (n - box.x - box.w / 2) * scale).toFixed(2));
  const y = (n: number): number => Number((41 + (n - box.y - box.h / 2) * scale).toFixed(2));
  function center(node: CanvasBox): [number, number] {
    const p = absolute(node);
    return [x(p.x + node.w / 2), y(p.y + node.h / 2)];
  }
  const radius = Math.max(1.3, Math.min(4, 38 * scale)).toFixed(2);
  const summary = [s.name, count(s.teams.length, "group"), count(s.people.length, "agent"), count(s.relations.length, "relationship")]
    .filter(Boolean).join(", ");
  return (
    <svg className="society-preview" viewBox="0 0 120 82" role="img" aria-label={summary}>
      {scene.frames.flatMap((f, i) => {
        if (!f.node) return [];
        const p = absolute(f);
        return [<rect key={"f" + i} className={f.node.color || "gold"} x={x(p.x)} y={y(p.y)} width={(f.w * scale).toFixed(2)}
          height={(f.h * scale).toFixed(2)} rx="1.6" />];
      })}
      {scene.edges.map(({ a, b, kind }, i) => {
        const [ax, ay] = center(a), [bx, by] = center(b);
        return <path key={"e" + i} d={`M${ax} ${ay} L${bx} ${by}`} strokeDasharray={kind === "shared" ? "2 2" : undefined} />;
      })}
      {[...scene.actors, ...scene.shared].map((t, i) => {
        const [cx, cy] = center(t);
        return <circle key={"a" + i} className={t.group.node?.color || "gold"} cx={cx} cy={cy} r={radius}
          fillOpacity={t.shared ? "0.35" : undefined} />;
      })}
    </svg>
  );
}
