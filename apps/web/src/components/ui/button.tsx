"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  // active: a visible press (slightly smaller and darker) so every click is noticed
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-[color,background-color,filter,transform] duration-100 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-wait aria-busy:opacity-80 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
  {
    variants: {
      variant: {
        default:
          "bg-brand-gradient text-primary-foreground hover:brightness-110 active:brightness-90",
        outline:
          "border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground active:bg-secondary",
        ghost: "hover:bg-accent hover:text-accent-foreground active:bg-secondary",
        destructive:
          "bg-destructive text-white shadow-xs hover:bg-destructive/90 active:brightness-90",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 rounded-lg px-3",
        lg: "h-10 rounded-md px-5",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

/**
 * A button. Inside a form, a submit button shows a spinner and can't be clicked twice while the
 * form is being saved, so people can see that their click is being worked on.
 */
function Button({
  className,
  variant,
  size,
  asChild = false,
  children,
  disabled,
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const { pending } = useFormStatus();
  const busy = !asChild && props.type !== "button" && props.type !== "reset" && pending;
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={asChild ? disabled : disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
