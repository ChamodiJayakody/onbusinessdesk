"use server";

import { recordSale, undoSale } from "@obd/application";
import { revalidatePath } from "next/cache";
import { todayIn } from "@/lib/labels";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const COUNTER = "/dashboard/counter";

/** "Sold N of this product": records the sale and its income, then back to the counter. */
export async function recordSaleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const name = String(formData.get("name") ?? "").slice(0, 120);
  await submit(
    async () => {
      const { total } = await recordSale(
        getDb(),
        actor,
        org.id,
        { itemId: formData.get("itemId"), quantity: formData.get("quantity") },
        todayIn(),
      );
      revalidatePath("/dashboard", "layout");
      const qty = String(formData.get("quantity") ?? "1");
      return `${COUNTER}?sold=${encodeURIComponent(`${qty} × ${name}`)}&total=${encodeURIComponent(total)}`;
    },
    { ok: COUNTER, error: COUNTER },
  );
}

export async function undoSaleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await undoSale(getDb(), actor, org.id, String(formData.get("saleId") ?? ""), todayIn());
      return `${COUNTER}?undone=1`;
    },
    { ok: COUNTER, error: COUNTER },
  );
}
