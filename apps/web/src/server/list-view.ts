import "server-only";
import { cookies } from "next/headers";
import { pickView, viewCookie, type ListKey, type ListView } from "@/lib/list-view";

/** The view for this list: the ?view= in the address, else this list's remembered choice, else its default. */
export async function listView(param: string | undefined, list: ListKey): Promise<ListView> {
  return pickView(param, (await cookies()).get(viewCookie(list))?.value, list);
}
