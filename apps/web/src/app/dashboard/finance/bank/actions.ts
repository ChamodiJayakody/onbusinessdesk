"use server";

import {
  AppError,
  confirmBankSuggestions,
  deleteStatement,
  ignoreBankLine,
  importStatement,
  matchBankLine,
  payInvoiceFromBankLine,
  recordBankLine,
  undoBankLine,
  uploadStatement,
} from "@obd/application";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const BANK = "/dashboard/finance/bank";
const withParam = (url: string, key: string, value: string) =>
  `${url.replace(/[?&](error|message)=[^&]*/g, "")}${url.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
/** Back to the statement page the form came from (only pages under Bank statements). */
const backOf = (f: FormData) => {
  const v = String(f.get("back") ?? "");
  return v.startsWith(BANK) ? v : BANK;
};

async function run(back: string, work: () => Promise<string | void>): Promise<never> {
  let message: string | void;
  try {
    message = await work();
  } catch (e) {
    if (e instanceof AppError) redirect(withParam(back, "error", e.message));
    throw e;
  }
  revalidatePath("/dashboard", "layout");
  redirect(message ? withParam(back, "message", message) : back);
}

export async function uploadStatementAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const file = formData.get("file");
  let id = "";
  try {
    if (!(file instanceof File) || file.size === 0)
      throw new AppError("VALIDATION", "Choose the CSV file first.");
    if (file.size > 2_000_000)
      throw new AppError("VALIDATION", "That file is too big. Download a shorter period.");
    ({ id } = await uploadStatement(getDb(), actor, org.id, {
      accountName: formData.get("accountName"),
      fileName: file.name,
      text: await file.text(),
    }));
  } catch (e) {
    if (e instanceof AppError) redirect(withParam(`${BANK}?tab=import`, "error", e.message));
    throw e;
  }
  redirect(`${BANK}/${id}`);
}

const mappingOf = (f: FormData) => ({
  headerRow: f.get("headerRow"),
  date: f.get("date"),
  description: f.get("description"),
  money: f.get("money"),
  debit: f.get("debit"),
  credit: f.get("credit"),
  amount: f.get("amount"),
  balance: f.get("balance"),
  dateFormat: f.get("dateFormat"),
});

export async function importStatementAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const id = String(formData.get("id") ?? "");
  await run(`${BANK}/${id}`, async () => {
    const r = await importStatement(getDb(), actor, org.id, id, mappingOf(formData));
    return [
      `${r.imported} line${r.imported === 1 ? "" : "s"} imported`,
      r.skipped ? `${r.skipped} already imported before (skipped)` : "",
      r.problems.length ? `${r.problems.length} row(s) couldn't be read` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  });
}

export async function deleteStatementAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(BANK, async () => {
    await deleteStatement(getDb(), actor, org.id, String(formData.get("id") ?? ""));
    return "Statement removed. Records made from it stay.";
  });
}

export async function confirmSuggestionsAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backOf(formData), async () => {
    const r = await confirmBankSuggestions(
      getDb(),
      actor,
      org.id,
      String(formData.get("id") ?? ""),
    );
    return `${r.matched} line${r.matched === 1 ? "" : "s"} matched`;
  });
}

/** One button for every kind of suggestion: match an existing record, or pay an invoice. */
export async function acceptSuggestionAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  const lineId = String(formData.get("lineId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  const targetId = String(formData.get("targetId") ?? "");
  await run(backOf(formData), async () => {
    if (kind === "invoice") {
      await payInvoiceFromBankLine(getDb(), actor, org.id, lineId, targetId);
      return "Payment recorded on the invoice";
    }
    await matchBankLine(getDb(), actor, org.id, lineId, { kind, id: targetId });
  });
}

export async function recordLineAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backOf(formData), async () => {
    await recordBankLine(getDb(), actor, org.id, String(formData.get("lineId") ?? ""), {
      as: formData.get("as"),
      description: formData.get("description"),
      categoryId: formData.get("categoryId"),
    });
    return formData.get("as") === "income" ? "Income recorded" : "Expense recorded";
  });
}

export async function ignoreLineAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backOf(formData), () =>
    ignoreBankLine(getDb(), actor, org.id, String(formData.get("lineId") ?? "")),
  );
}

export async function undoLineAction(formData: FormData) {
  const { actor, org } = await requireActiveOrg();
  await run(backOf(formData), () =>
    undoBankLine(getDb(), actor, org.id, String(formData.get("lineId") ?? "")),
  );
}
