"use server";

import { adjustStock, receiveStock, setStockSettings } from "@obd/application";
import { todayIn } from "@/lib/labels";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const PAGE = "/dashboard/inventory";
const reopen = (what: string, item: FormDataEntryValue | null) =>
  `${PAGE}?do=${what}&item=${encodeURIComponent(String(item ?? ""))}`;

/** Stock coming in (optionally with what it cost, which also goes into expenses). */
export async function receiveStockAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await receiveStock(
        getDb(),
        actor,
        org.id,
        {
          itemId: formData.get("itemId"),
          quantity: formData.get("quantity"),
          supplierId: formData.get("supplierId"),
          cost: formData.get("cost"),
          movedOn: formData.get("movedOn"),
          note: formData.get("note"),
        },
        todayIn(),
      );
      return `${PAGE}?message=Stock received`;
    },
    { ok: PAGE, error: reopen("receive", formData.get("itemId")) },
  );
}

/** A recount: set the count to what is really there, with the reason. */
export async function adjustStockAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      const { change } = await adjustStock(
        getDb(),
        actor,
        org.id,
        {
          itemId: formData.get("itemId"),
          counted: formData.get("counted"),
          note: formData.get("note"),
        },
        todayIn(),
      );
      return `${PAGE}?message=${encodeURIComponent(
        change === 0
          ? "Count confirmed, no change"
          : `Count corrected (${change > 0 ? "+" : ""}${change})`,
      )}`;
    },
    { ok: PAGE, error: reopen("count", formData.get("itemId")) },
  );
}

/** Whether a product's stock is counted, and the low-stock warning level. */
export async function stockSettingsAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await setStockSettings(getDb(), actor, org.id, {
        itemId: formData.get("itemId"),
        trackStock: formData.get("trackStock"),
        lowStockAt: formData.get("lowStockAt"),
      });
      return `${PAGE}?message=Saved`;
    },
    { ok: PAGE, error: reopen("settings", formData.get("itemId")) },
  );
}
