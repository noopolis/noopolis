// A link to a page of the app: a router link over HTTP, one that navigation.ts follows in the offline file build.
import * as React from "react";
import { Link } from "wouter";

export type AppLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export function AppLink({ href, ...props }: AppLinkProps): React.JSX.Element {
  if (href.startsWith("file:")) return <a data-app-link href={href} {...props} />;
  const url = new URL(href);
  return <Link href={url.pathname + url.search + url.hash} {...props} />;
}
