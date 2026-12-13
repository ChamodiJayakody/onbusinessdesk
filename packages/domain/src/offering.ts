/**
 * What a business sells. It shapes the menus and Home: a products business sees the sales
 * counter and products first and no projects or timesheets; a services business the reverse;
 * "both" sees everything.
 */
export const OFFERINGS = ["services", "products", "both"] as const;
export type Offering = (typeof OFFERINGS)[number];

export const isOffering = (v: unknown): v is Offering =>
  typeof v === "string" && (OFFERINGS as readonly string[]).includes(v);

export const OFFERING_CHOICES: { value: Offering; label: string; hint: string }[] = [
  {
    value: "services",
    label: "Services",
    hint: "Work for clients: projects, tasks and time (e.g. a design studio).",
  },
  {
    value: "products",
    label: "Products",
    hint: "Things you sell from a price list (e.g. a book shop).",
  },
  { value: "both", label: "Both", hint: "Some of each (e.g. a print shop that also designs)." },
];

/** Does a business with this offering use projects, tasks and time? */
export const sellsServices = (o: Offering) => o !== "products";
/** Does it sell products (counter, stock)? */
export const sellsProducts = (o: Offering) => o !== "services";
