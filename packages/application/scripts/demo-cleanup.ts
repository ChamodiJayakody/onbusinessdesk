import type postgres from "postgres";

/** The demo businesses seed:demo makes (and the single one older versions made). */
export const DEMO_NAMES = [
  "Lakpura Hardware (demo)",
  "Blue Lotus Digital (demo)",
  "Island Print & Design (demo)",
  "Lanka Traders (demo)",
];
const DEMO_EMAIL = "%@demo.onbusinessdesk.local";

/**
 * Deletes one business and everything in it. Children that protect their parents ("restrict":
 * money records, sales, stock) go first, inside one transaction, so it is all or nothing.
 * Uses the ADMIN connection.
 */
export async function deleteBusiness(admin: postgres.Sql, id: string): Promise<void> {
  await admin.begin(async (tx) => {
    // lets the invoice/quote/time guards release this business's rows (migration 0030)
    await tx`select set_config('obd.deleting_org', ${id}, true)`;
    await tx`delete from stock_moves where org_id = ${id}`;
    await tx`delete from item_sales where org_id = ${id}`;
    await tx`delete from counter_receipts where org_id = ${id}`;
    await tx`delete from invoice_payments where org_id = ${id}`;
    await tx`delete from invoices where org_id = ${id}`;
    await tx`delete from quotes where org_id = ${id}`;
    await tx`delete from finance_entries where org_id = ${id}`;
    await tx`delete from projects where org_id = ${id}`;
    await tx`delete from organizations where id = ${id}`;
  });
}

/** Demo teammates (placeholder people) who no longer belong to any business. */
export async function removeLonelyDemoPeople(admin: postgres.Sql): Promise<number> {
  const gone = await admin`delete from users u where u.email like ${DEMO_EMAIL}
    and not exists (select 1 from memberships m where m.user_id = u.id) returning u.id`;
  return gone.length;
}

/**
 * Removes demo businesses made by seed:demo, and everything in them. Only a business with one of
 * the demo names, owned by `ownerId`, whose other members are all demo placeholders is removed,
 * so a real business is never touched. `keep` newest ones stay. Returns how many were removed.
 */
export async function removeDemoBusinesses(
  admin: postgres.Sql,
  ownerId: string,
  keep = 0,
): Promise<number> {
  const demos = await admin<{ id: string }[]>`
    select o.id::text from organizations o
    where o.name in ${admin(DEMO_NAMES)}
      and exists (select 1 from memberships m
                  where m.org_id = o.id and m.user_id = ${ownerId} and m.role_key = 'owner')
      and not exists (select 1 from memberships m join users u on u.id = m.user_id
                      where m.org_id = o.id and m.user_id <> ${ownerId}
                        and u.email not like ${DEMO_EMAIL})
    order by o.created_at desc`;
  const remove = demos.slice(keep);
  for (const { id } of remove) await deleteBusiness(admin, id);
  if (remove.length) await removeLonelyDemoPeople(admin);
  return remove.length;
}
