import * as React from "react";
import { Link } from "wouter";

export function AppLink({ href, ...props }) {
  if (href.startsWith("file:")) return <a href={href} {...props} />;
  const url = new URL(href);
  return <Link href={url.pathname + url.search + url.hash} {...props} />;
}
