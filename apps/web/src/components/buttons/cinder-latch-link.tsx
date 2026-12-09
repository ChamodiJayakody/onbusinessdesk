import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";

import {
  CINDER_CLASSES,
  CINDER_SHELL,
  CinderLayers,
} from "@/components/buttons/cinder-latch-styles";
import { cn } from "@/lib/cn";

/** The Cinder Latch button's look on a link (for "Sign up free" and similar). */
export function CinderLatchLink({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof Link>) {
  return (
    <Link
      data-slot="cinder-latch-link"
      className={cn(CINDER_CLASSES, "inline-flex items-center justify-center", className)}
      style={{ background: CINDER_SHELL }}
      {...props}
    >
      <CinderLayers>{children}</CinderLayers>
    </Link>
  );
}
