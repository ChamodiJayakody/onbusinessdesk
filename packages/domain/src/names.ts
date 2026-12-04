/**
 * The name to show for a person. Their own full name when they have one; otherwise a readable
 * name made from their email ("nimali.perera@x.lk" → "Nimali Perera"), never the whole address,
 * so other people's emails aren't shown all over the app.
 */
export function displayName(fullName: string | null | undefined, email: string): string {
  const name = fullName?.trim();
  if (name) return name;
  const local = email.split("@")[0] ?? "";
  const words = local
    .split(/[._\-+]+/)
    .map((w) => w.replace(/\d+/g, ""))
    .filter(Boolean);
  if (words.length === 0) return "Team member";
  return words.map((w) => w[0]!.toUpperCase() + w.slice(1).toLowerCase()).join(" ");
}
