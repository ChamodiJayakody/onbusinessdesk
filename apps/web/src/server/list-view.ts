import "server-only";
import { cookies } from "next/headers";
import { VIEW_COOKIE, pickView, type ListView } from "@/lib/list-view";

/** The list view for this page: the ?view= in the address, else the remembered choice. */
export async function listView(param: string | undefined): Promise<ListView> {
  return pickView(param, (await cookies()).get(VIEW_COOKIE)?.value);
}
