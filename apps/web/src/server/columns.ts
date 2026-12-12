import "server-only";
import { cookies } from "next/headers";
import { columnsCookie } from "@/lib/columns";

/** The columns this person hid in a table (remembered per list). */
export async function hiddenColumns(list: string): Promise<string[]> {
  const raw = (await cookies()).get(columnsCookie(list))?.value;
  return raw ? decodeURIComponent(raw).split(",").filter(Boolean) : [];
}
