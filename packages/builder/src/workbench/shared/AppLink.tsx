// A link to a page of the app: a router link over HTTP, a plain link in the offline file build.
import * as React from "react";
import { Link } from "wouter";

export type AppLinkProps = React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export function AppLink({ href, ...props }: AppLinkProps): React.JSX.Element {
  if (href.startsWith("file:")) return <a href={href} {...props} />;
  const url = new URL(href);
  return <Link href={url.pathname + url.search + url.hash} {...props} />;
}
