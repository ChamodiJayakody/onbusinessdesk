"use server";

import { AppError, recordReceipt, undoReceipt } from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayIn } from "@/lib/labels";
import { submit } from "@/server/action";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const COUNTER = "/dashboard/counter";

export type TillState = { error?: string };

/**
 * Completes the sale in the basket. The basket travels as JSON (lines, discount, payment); on a
 * refusal the message comes back and the basket stays as it was.
 */
export async function completeSaleAction(_prev: TillState, formData: FormData): Promise<TillState> {
  const { actor, org } = await requireActiveOrg();
  let input: unknown;
  try {
    input = JSON.parse(String(formData.get("sale") ?? "{}"));
  } catch {
    return { error: "The basket couldn't be read. Try again." };
  }
  let target: string;
  try {
    const r = await recordReceipt(getDb(), actor, org.id, input, todayIn());
    target = `${COUNTER}?receipt=${r.id}${r.change ? `&change=${encodeURIComponent(r.change)}` : ""}`;
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(target);
}

export async function undoSaleAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await submit(
    async () => {
      await undoReceipt(getDb(), actor, org.id, String(formData.get("receiptId") ?? ""), todayIn());
      return `${COUNTER}?undone=1`;
    },
    { ok: COUNTER, error: COUNTER },
  );
}
