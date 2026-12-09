/*
 * Cinder Latch button, from Opensource UI (https://opensourceui.com) by Bidyut Kundu.
 * MIT License. Copyright (c) 2026 Bidyut Kundu.
 * Changed here: the classes and layers live in cinder-latch-styles.tsx, shared with CinderLatchLink.
 */
"use client";

import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from "react";

import {
  CINDER_CLASSES,
  CINDER_SHELL,
  CinderLayers,
} from "@/components/buttons/cinder-latch-styles";
import { cn } from "@/lib/cn";

export type CinderLatchButtonProps = Readonly<
  {
    children?: ReactNode;
  } & ComponentPropsWithoutRef<"button">
>;

export const CinderLatchButton = forwardRef<HTMLButtonElement, CinderLatchButtonProps>(
  ({ children = "Unlock", className, type = "button", disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        data-slot="cinder-latch-button"
        className={cn(CINDER_CLASSES, className)}
        style={{ background: CINDER_SHELL }}
        {...props}
      >
        <CinderLayers>{children}</CinderLayers>
      </button>
    );
  },
);

CinderLatchButton.displayName = "CinderLatchButton";
