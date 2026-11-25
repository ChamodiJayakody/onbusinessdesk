/** "Chamodi Jayakody" → "CJ"; with no name, "chamodi@example.com" → "CE". */
export function initials(nameOrEmail: string): string {
  return (
    nameOrEmail
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}
