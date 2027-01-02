import * as React from "react";
import type { BuildDockProps } from "./BuildDock.tsx";
import type { MeasureDockProps } from "./MeasureDock.tsx";

export const loadBuildDock = () => import("./BuildDock.tsx");
export const loadMeasureDock = () => import("./MeasureDock.tsx");

const Build = React.lazy(() => loadBuildDock().then(m => ({ default: m.BuildDock })));
const Measure = React.lazy(() => loadMeasureDock().then(m => ({ default: m.MeasureDock })));

export function BuildDock(props: BuildDockProps): React.JSX.Element {
  return <React.Suspense fallback={<div aria-busy="true" />}><Build {...props} /></React.Suspense>;
}

export function MeasureDock(props: MeasureDockProps): React.JSX.Element {
  return <React.Suspense fallback={<div aria-busy="true" />}><Measure {...props} /></React.Suspense>;
}
