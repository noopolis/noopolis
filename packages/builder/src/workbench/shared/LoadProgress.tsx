// The one small loading indicator: the layer still on its way and a thin bar of finished steps. It floats
// beside its host, so appearing and leaving never moves anything.
import * as React from "react";
import { useLoading } from "./loading.ts";

export function LoadProgress(): React.JSX.Element | null {
  const loading = useLoading();
  if (!loading) return null;
  return <div className="load-progress" role="status" data-layer={loading.layer}>
    <span>{loading.label}</span>
    <progress max={loading.total} value={loading.done} aria-label={loading.label} />
  </div>;
}
