/**
 * Shared pieces for the demo businesses (seed-products.ts, seed-both.ts): a team of placeholder
 * people, back-dated chat, leave around today, Sri Lanka's holidays, staff details and a bank
 * statement built from what is in the business. The placeholder people can't sign in.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "@obd/db";
import { SRI_LANKA_HOLIDAYS } from "@obd/domain";
import type postgres from "postgres";
import {
  acceptInvitation,
  decideLeave,
  getStatement,
  importSriLankaHolidays,
  importStatement,
  inviteMember,
  listStaff,
  openChat,
  postChatMessage,
  requestLeave,
  runDailyChecks,
  updateDepartment,
  updateStaffWork,
  uploadStatement,
  type Actor,
} from "../src/index";

export type Kit = {
  admin: postgres.Sql;
  db: Db;
  owner: Actor;
  o: string;
  day: (offset: number) => string;
};

/** Invites and signs up placeholder teammates. `role` is a built-in role or "custom:<id>". */
export async function makeTeam<N extends string>(
  k: Kit,
  people: readonly (readonly [name: string, role: string])[],
): Promise<Record<N, Actor>> {
  const team = {} as Record<N, Actor>;
  for (const [name, roleKey] of people) {
    const slug = name.toLowerCase().replace(/[^a-z]+/g, ".");
    const person: Actor = {
      userId: randomUUID(),
      email: `${slug}.${k.o.slice(0, 6)}@demo.onbusinessdesk.local`,
      name,
    };
    const { token } = await inviteMember(k.db, k.owner, k.o, { email: person.email, roleKey });
    await acceptInvitation(k.db, person, token);
    await k.admin`update users set full_name = ${name} where id = ${person.userId}`;
    team[name.split(" ")[0] as N] = person;
  }
  // everyone "joined" a month ago, so older chat counts as read or unread where it should
  await k.admin`update memberships set created_at = now() - interval '30 days' where org_id = ${k.o}`;
  return team;
}

/** A chat message, back-dated `minutesAgo`. `room` is "general", "p-<projectId>" or "dm-<userId>". */
export async function say(k: Kit, by: Actor, room: string, body: string, minutesAgo: number) {
  const r = await openChat(k.db, by, k.o, room);
  const { id } = await postChatMessage(k.db, by, k.o, r.id, body);
  const at = new Date(Date.now() - minutesAgo * 60000);
  await k.admin`update chat_messages set created_at = ${at} where id = ${id}`;
  await k.admin`update chat_conversations set last_message_at = (select max(created_at) from chat_messages where conversation_id = ${r.id}) where id = ${r.id}`;
}

/** Sri Lanka's gazetted holidays for every year the app knows. Returns their dates. */
export async function holidays(k: Kit): Promise<Set<string>> {
  for (const year of Object.keys(SRI_LANKA_HOLIDAYS))
    await importSriLankaHolidays(k.db, k.owner, k.o, { year, set: "all" });
  return new Set(
    Object.values(SRI_LANKA_HOLIDAYS)
      .flat()
      .map((h) => h.date),
  );
}

/** Asks for leave from the first working day on or after `from` (skipping weekends and holidays). */
export async function askLeave(
  k: Kit,
  closed: Set<string>,
  who: Actor,
  type: string,
  from: number,
  length: number,
  extra: Record<string, unknown> = {},
) {
  let start = from;
  while (
    [0, 6].includes(new Date(`${k.day(start)}T00:00:00Z`).getUTCDay()) ||
    closed.has(k.day(start))
  )
    start++;
  return requestLeave(k.db, who, k.o, {
    type,
    startDate: k.day(start),
    endDate: k.day(start + length - 1),
    ...extra,
  });
}

export const approve = (k: Kit, by: Actor, id: string, note?: string) =>
  decideLeave(k.db, by, k.o, id, { decision: "approve", note });

/** Names a department and gives it a manager (and switches it on). */
export const department = (k: Kit, key: string, name: string, manager?: Actor) =>
  updateDepartment(k.db, k.owner, k.o, key, {
    name,
    managerUserId: manager?.userId ?? "",
    active: "on",
  });

/** Work details for the staff directory: job title, department (by name), manager, start. */
export async function staff(
  k: Kit,
  rows: [
    who: Actor,
    title: string,
    dept: string | null,
    manager: Actor | null,
    startOffset: number,
    type?: string,
  ][],
) {
  const { departments } = await listStaff(k.db, k.owner, k.o);
  for (const [who, jobTitle, dept, manager, start, type] of rows)
    await updateStaffWork(k.db, k.owner, k.o, who.userId, {
      jobTitle,
      departmentId: dept ? (departments.find((d) => d.name === dept)?.id ?? "") : "",
      managerUserId: manager?.userId ?? "",
      employmentType: type ?? "full_time",
      startDate: k.day(start),
    });
}

/**
 * A bank statement CSV in Commercial Bank's layout, from the last month's payments, counter
 * takings and expenses in the business, plus a few lines to sort out, imported ready to match.
 */
export async function bankStatement(
  k: Kit,
  bank: string,
  extra: { d: number; t: string; out?: number; in?: number }[],
) {
  const { admin, o, day } = k;
  const fmt = (minor: bigint) => (Number(minor) / 100).toFixed(2);
  const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const paid = await admin<{ d: string; a: bigint; n: string; c: string }[]>`
    select p.payment_date::text d, p.amount_minor a, i.number n, c.name c
    from invoice_payments p join invoices i on i.id = p.invoice_id join contacts c on c.id = i.contact_id
    where p.org_id = ${o} and p.reversed_at is null and p.payment_date >= ${day(-30)}
    order by p.payment_date limit 5`;
  const spent = await admin<{ d: string; a: bigint; t: string }[]>`
    select entry_date::text d, amount_minor a, description t from finance_entries
    where org_id = ${o} and kind = 'expense' and deleted_at is null and entry_date >= ${day(-30)}
      and description not like 'Stock in%'
    order by entry_date limit 5`;
  const takings = await admin<{ d: string; a: bigint }[]>`
    select sold_on::text d, sum(total_minor) a from counter_receipts
    where org_id = ${o} and undone_at is null and payment_method in ('card','online') and sold_on >= ${day(-10)} and sold_on < ${day(0)}
    group by sold_on order by sold_on limit 4`;
  type Row = { d: string; t: string; out?: bigint; in?: bigint };
  const rows: Row[] = [
    ...paid.map((p) => ({ d: p.d, t: `CEFT ${p.c.toUpperCase()} ${p.n}`, in: BigInt(p.a) })),
    ...spent.map((e) => ({ d: e.d, t: e.t.toUpperCase(), out: BigInt(e.a) })),
    ...takings.map((t) => ({ d: t.d, t: "CARD SETTLEMENT POS 7781", in: BigInt(t.a) })),
    ...extra.map((x): Row => ({
      d: day(x.d),
      t: x.t,
      ...(x.out ? { out: BigInt(Math.round(x.out * 100)) } : {}),
      ...(x.in ? { in: BigInt(Math.round(x.in * 100)) } : {}),
    })),
  ].sort((a, b) => a.d.localeCompare(b.d));
  let balance = 250000000n;
  const csv = [
    `${bank} - Statement of Account (demo)`,
    "Txn Date,Value Date,Description,Withdrawals,Deposits,Balance",
    `,,Balance B/F,,,${fmt(balance)}`,
    ...rows.map((r) => {
      balance += (r.in ?? 0n) - (r.out ?? 0n);
      return `${dmy(r.d)},${dmy(r.d)},"${r.t}",${r.out ? fmt(r.out) : ""},${r.in ? fmt(r.in) : ""},${fmt(balance)}`;
    }),
  ].join("\n");
  const { id } = await uploadStatement(k.db, k.owner, o, {
    accountName: `${bank.split(" ")[0]} current account`,
    fileName: "bank-statement.csv",
    text: csv,
  });
  const st = await getStatement(k.db, k.owner, o, id);
  if (st.preview?.mapping) await importStatement(k.db, k.owner, o, id, st.preview.mapping);
}

/** Birthdays shared around today (for Home's celebration cards). */
export async function birthdays(k: Kit, people: [Actor, number][]) {
  for (const [who, offset] of people) {
    const [m, d] = k.day(offset).slice(5).split("-").map(Number) as [number, number];
    await k.admin`update users set birth_month = ${m}, birth_day = ${d}, show_birthday = true where id = ${who.userId}`;
  }
}

/** Runs today's checks, so the bell has overdue invoices, things due today and low stock. */
export const dailyChecks = (k: Kit) => runDailyChecks(k.db, k.o, k.day(0));
