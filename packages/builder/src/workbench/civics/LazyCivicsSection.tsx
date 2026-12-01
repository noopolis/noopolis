// The Government section loads in its own chunk with its editors. Until it arrives the outline shows the
// section's frame with skeleton lines, so nothing moves when it lands.
import * as React from "react";
import type { CivicsSectionProps } from "./CivicsSection.tsx";

const Section = React.lazy(() => import("./CivicsSection.tsx").then((module) => ({ default: module.CivicsSection })));

export function CivicsSkeleton(): React.JSX.Element {
  return <section className="outline-section civic-section" data-section="government" aria-busy="true" aria-label="Government">
    <span className="skeleton skeleton-name" /><span className="skeleton skeleton-line" />
  </section>;
}

export function LazyCivicsSection(props: CivicsSectionProps): React.JSX.Element {
  return <React.Suspense fallback={<CivicsSkeleton />}><Section {...props} /></React.Suspense>;
}
