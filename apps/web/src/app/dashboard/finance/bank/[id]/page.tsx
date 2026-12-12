import { AppError, getStatement, type BankLineRow, type BankStatement } from "@obd/application";
import { DATE_FORMATS } from "@obd/domain";
import { Check, Undo2 } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormError } from "@/components/form-error";
import { BackLink, PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  acceptSuggestionAction,
  confirmSuggestionsAction,
  ignoreLineAction,
  importStatementAction,
  recordLineAction,
  undoLineAction,
} from "../actions";

type Search = Record<string, string | undefined>;

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export default async function StatementPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  if (!access.permissions["finance.payment.read"]) notFound();
  const { id } = await params;
  const sp = await searchParams;
  // a column choice being tried out ("Check") comes in the address
  const trying = sp.date !== undefined ? sp : undefined;
  const statement = await getStatement(getDb(), actor, org.id, id, trying).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const canAct = Boolean(access.permissions["finance.payment.post"]);

  return (
    <div className="grid w-full max-w-6xl gap-4">
      <BackLink href="/dashboard/finance/bank" current={statement.accountName}>
        Bank statements
      </BackLink>
      <PageHeader eyebrow={statement.fileName} title={statement.accountName} />
      <FormError message={sp.error} />
      <Notice message={sp.message} />
      {statement.status === "mapping" ? (
        <ColumnCheck s={statement} canAct={canAct} />
      ) : (
        <Lines s={statement} canAct={canAct} filter={sp.show ?? "todo"} />
      )}
    </div>
  );
}

/** Step 2: which column is which. Changing a choice and pressing Check shows the result. */
function ColumnCheck({ s, canAct }: { s: BankStatement; canAct: boolean }) {
  const p = s.preview!;
  const m = p.mapping;
  const cols = Array.from({ length: p.columns }, (_, i) => i);
  const header = m ? (p.rows[m.headerRow] ?? []) : (p.rows[0] ?? []);
  const name = (i: number) =>
    `${String.fromCharCode(65 + (i % 26))}${header[i] ? ` · ${header[i]}` : ""}`;
  const select = (field: string, value: number | null | undefined, optional = false) => (
    <select id={field} name={field} defaultValue={value ?? ""} className={selectClass}>
      {optional && <option value="">None</option>}
      {cols.map((i) => (
        <option key={i} value={i}>
          {name(i)}
        </option>
      ))}
    </select>
  );
  const hidden = m && (
    <>
      {Object.entries(m).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v === null ? "" : String(v)} />
      ))}
    </>
  );

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Check the columns</CardTitle>
          <CardDescription>
            {m
              ? "We guessed which column is which. Check the sample on the right, change anything that's wrong and press Check."
              : "We couldn't tell which column is which. Choose them below and press Check."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          <form className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="headerRow">Column names are in row</Label>
                <select
                  id="headerRow"
                  name="headerRow"
                  defaultValue={m?.headerRow ?? 0}
                  className={selectClass}
                >
                  {p.rows.map((_, i) => (
                    <option key={i} value={i}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="dateFormat">Dates look like</Label>
                <select
                  id="dateFormat"
                  name="dateFormat"
                  defaultValue={m?.dateFormat ?? "DD/MM/YYYY"}
                  className={selectClass}
                >
                  {DATE_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="date">Date</Label>
                {select("date", m?.date)}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="description">Description</Label>
                {select("description", m?.description)}
              </div>
            </div>
            <fieldset className="grid gap-2 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">Money</legend>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="money"
                  value="split"
                  defaultChecked={(m?.money ?? "split") === "split"}
                  className="accent-primary"
                />
                Separate columns for money out and money in
              </label>
              <div className="grid grid-cols-2 gap-3 pl-6">
                <div className="grid gap-1.5">
                  <Label htmlFor="debit" className="text-xs">
                    Money out (debit, withdrawal)
                  </Label>
                  {select("debit", m?.debit, true)}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="credit" className="text-xs">
                    Money in (credit, deposit)
                  </Label>
                  {select("credit", m?.credit, true)}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="money"
                  value="signed"
                  defaultChecked={m?.money === "signed"}
                  className="accent-primary"
                />
                One amount column (minus means money out)
              </label>
              <div className="grid grid-cols-2 gap-3 pl-6">
                <div className="grid gap-1.5">
                  <Label htmlFor="amount" className="text-xs">
                    Amount
                  </Label>
                  {select("amount", m?.amount, true)}
                </div>
              </div>
            </fieldset>
            <div className="grid max-w-xs gap-1.5">
              <Label htmlFor="balance">Balance (optional)</Label>
              {select("balance", m?.balance, true)}
            </div>
            <Button type="submit" variant="outline" className="w-fit">
              Check
            </Button>
          </form>

          <div className="grid content-start gap-3">
            <p className="text-sm font-semibold">How the lines will be read</p>
            {p.sample.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                No lines can be read with these choices. Check the date column and how dates look.
              </p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {p.sample.map((l, i) => (
                  <li key={i} className="flex items-center gap-3 px-3 py-2">
                    <span className="w-16 shrink-0 text-muted-foreground tabular-nums">
                      {shortDate(l.date)}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{l.description}</span>
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        l.amount.startsWith("-") ? "text-destructive" : "text-[#13703f]",
                      )}
                    >
                      {l.amount.startsWith("-") ? "" : "+"}
                      {formatMoney(l.amount, "")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {p.problems.map((x) => (
              <p key={x} className="text-sm text-destructive">
                {x}
              </p>
            ))}
            {canAct && m && p.sample.length > 0 && (
              <form action={importStatementAction}>
                <input type="hidden" name="id" value={s.id} />
                {hidden}
                <Button type="submit">Import the lines</Button>
              </form>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>The file</CardTitle>
          <CardDescription>The first rows, as they are in the file.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="text-xs">
            <thead>
              <tr>
                <th className="px-2 py-1 text-left text-muted-foreground">Row</th>
                {cols.map((i) => (
                  <th key={i} className="px-2 py-1 text-left text-muted-foreground">
                    {String.fromCharCode(65 + (i % 26))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {p.rows.map((r, ri) => (
                <tr key={ri} className={cn(m?.headerRow === ri && "bg-secondary font-semibold")}>
                  <td className="px-2 py-1 text-muted-foreground">{ri + 1}</td>
                  {cols.map((i) => (
                    <td key={i} className="max-w-56 truncate px-2 py-1 whitespace-nowrap">
                      {r[i] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}

const STATUS_LABEL: Record<BankLineRow["status"], string> = {
  new: "To do",
  matched: "Matched",
  recorded: "Recorded",
  ignored: "Ignored",
};

/** Step 3: go through the lines. */
function Lines({ s, canAct, filter }: { s: BankStatement; canAct: boolean; filter: string }) {
  const base = `/dashboard/finance/bank/${s.id}`;
  const back = filter === "todo" ? base : `${base}?show=${filter}`;
  const shown = s.lines.filter((l) =>
    filter === "todo" ? l.status === "new" : filter === "done" ? l.status !== "new" : true,
  );
  const suggestable = s.lines.filter((l) => l.suggestion && l.suggestion.kind !== "invoice").length;
  const tabs = [
    { key: "todo", label: "To do", count: s.counts.new },
    { key: "done", label: "Done", count: s.counts.matched + s.counts.recorded + s.counts.ignored },
    { key: "all", label: "All", count: s.lines.length },
  ];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border bg-card px-4 py-3 text-sm">
        <span>
          Money in{" "}
          <b className="text-[#13703f] tabular-nums">{formatMoney(s.totals.moneyIn, s.currency)}</b>
        </span>
        <span>
          Money out{" "}
          <b className="text-destructive tabular-nums">
            {formatMoney(s.totals.moneyOut, s.currency)}
          </b>
        </span>
        <span className="text-muted-foreground">
          {s.counts.matched} matched · {s.counts.recorded} recorded · {s.counts.ignored} ignored
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border bg-card p-0.5 text-sm">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={t.key === "todo" ? base : `${base}?show=${t.key}`}
              aria-current={filter === t.key ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1 font-medium",
                filter === t.key
                  ? "bg-secondary text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label} <span className="tabular-nums">{t.count}</span>
            </Link>
          ))}
        </div>
        {canAct && suggestable > 0 && (
          <form action={confirmSuggestionsAction}>
            <input type="hidden" name="id" value={s.id} />
            <input type="hidden" name="back" value={back} />
            <Button type="submit" size="sm">
              <Check className="size-4" aria-hidden /> Confirm {suggestable} suggested match
              {suggestable === 1 ? "" : "es"}
            </Button>
          </form>
        )}
      </div>

      {shown.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
          {filter === "todo" ? "All lines are done. 🎉" : "Nothing here."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {shown.map((l) => (
            <LineRow key={l.id} l={l} s={s} canAct={canAct} back={back} />
          ))}
        </ul>
      )}
    </div>
  );
}

function LineRow({
  l,
  s,
  canAct,
  back,
}: {
  l: BankLineRow;
  s: BankStatement;
  canAct: boolean;
  back: string;
}) {
  const out = l.amount.startsWith("-");
  const as = out ? "expense" : "income";
  const canRecord = out ? s.canRecordExpense : s.canRecordIncome;
  const categories = s.categories.filter((c) => c.kind === as);
  return (
    <li className="grid gap-2 px-4 py-3 text-sm md:grid-cols-[70px_minmax(0,1fr)_130px_minmax(0,1.3fr)] md:items-center md:gap-4">
      <span className="text-muted-foreground tabular-nums">{shortDate(l.date)}</span>
      <span className="min-w-0 font-medium break-words">{l.description}</span>
      <span
        className={cn(
          "font-bold tabular-nums md:text-right",
          out ? "text-destructive" : "text-[#13703f]",
        )}
      >
        {out ? "−" : "+"}
        {formatMoney(l.amount.replace("-", ""), "")}
      </span>
      <div className="grid gap-2">
        {l.status !== "new" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs font-semibold",
                l.status === "ignored"
                  ? "bg-muted text-muted-foreground"
                  : "bg-[#e2f5ea] text-[#13703f]",
              )}
            >
              {STATUS_LABEL[l.status]}
            </span>
            {l.linked && (
              <Link href={l.linked.href} className="min-w-0 truncate text-primary hover:underline">
                {l.linked.label}
              </Link>
            )}
            {canAct && (
              <form action={undoLineAction} className="ml-auto">
                <input type="hidden" name="lineId" value={l.id} />
                <input type="hidden" name="back" value={back} />
                <button
                  type="submit"
                  className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
                  title="Back to To do"
                >
                  <Undo2 className="size-3.5" aria-hidden /> Undo
                </button>
              </form>
            )}
          </div>
        ) : (
          canAct && (
            <>
              {l.suggestion && (
                <form
                  action={acceptSuggestionAction}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-secondary/60 px-2.5 py-1.5"
                >
                  <input type="hidden" name="lineId" value={l.id} />
                  <input type="hidden" name="kind" value={l.suggestion.kind} />
                  <input type="hidden" name="targetId" value={l.suggestion.id} />
                  <input type="hidden" name="back" value={back} />
                  <span className="min-w-0 flex-1 truncate">
                    {l.suggestion.strong && <b className="text-[#13703f]">Likely: </b>}
                    {l.suggestion.label}
                  </span>
                  <Button type="submit" size="sm">
                    {l.suggestion.kind === "invoice" ? "Record payment" : "Match"}
                  </Button>
                </form>
              )}
              <details className="group">
                <summary className="cursor-pointer text-xs font-semibold text-primary">
                  {l.suggestion
                    ? "Something else…"
                    : out
                      ? "Record or ignore…"
                      : "Record or ignore…"}
                </summary>
                <div className="mt-2 grid gap-2">
                  {canRecord && (
                    <form
                      action={recordLineAction}
                      className="grid gap-2 rounded-md border p-2.5 sm:grid-cols-[1fr_160px_auto] sm:items-end"
                    >
                      <input type="hidden" name="lineId" value={l.id} />
                      <input type="hidden" name="as" value={as} />
                      <input type="hidden" name="back" value={back} />
                      <div className="grid gap-1">
                        <Label htmlFor={`d-${l.id}`} className="text-xs">
                          Record as {as === "income" ? "income" : "an expense"}
                        </Label>
                        <Input
                          id={`d-${l.id}`}
                          name="description"
                          defaultValue={l.description.slice(0, 200)}
                          required
                          minLength={2}
                          maxLength={200}
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor={`c-${l.id}`} className="text-xs">
                          Category
                        </Label>
                        <select
                          id={`c-${l.id}`}
                          name="categoryId"
                          defaultValue=""
                          className={selectClass}
                        >
                          <option value="">None</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <Button type="submit" size="sm" variant="outline">
                        Record
                      </Button>
                    </form>
                  )}
                  <form action={ignoreLineAction}>
                    <input type="hidden" name="lineId" value={l.id} />
                    <input type="hidden" name="back" value={back} />
                    <Button type="submit" size="sm" variant="ghost">
                      Ignore (e.g. a transfer between your own accounts)
                    </Button>
                  </form>
                </div>
              </details>
            </>
          )
        )}
      </div>
    </li>
  );
}
