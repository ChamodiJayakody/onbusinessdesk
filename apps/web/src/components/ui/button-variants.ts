import { cva } from "class-variance-authority";

/** Button looks, shared by <Button> and links styled as buttons (also in server components). */
export const buttonVariants = cva(
  // active: a visible press (slightly smaller and darker) so every click is noticed
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold transition-[color,background-color,filter,transform] duration-100 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-wait aria-busy:opacity-80 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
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
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3",
        lg: "h-10 px-5",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
