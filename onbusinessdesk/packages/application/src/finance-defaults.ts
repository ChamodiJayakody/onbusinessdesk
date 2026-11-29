/** Categories every new business starts with (also added to existing businesses by migration 0011). */
export const DEFAULT_CATEGORIES: { kind: "income" | "expense"; name: string }[] = [
  ...[
    "Rent",
    "Salaries & wages",
    "Utilities",
    "Software & subscriptions",
    "Travel & transport",
    "Marketing",
    "Office supplies",
    "Professional fees",
    "Bank charges",
    "Other expenses",
  ].map((name) => ({ kind: "expense" as const, name })),
  ...["Sales", "Services", "Other income"].map((name) => ({ kind: "income" as const, name })),
];
