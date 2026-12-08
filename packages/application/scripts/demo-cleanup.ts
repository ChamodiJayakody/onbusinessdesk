import type postgres from "postgres";

export const DEMO_NAME = "Lanka Traders (demo)";
const DEMO_EMAIL = "%@demo.onbusinessdesk.local";

/**
 * Removes demo businesses made by seed:demo, and everything in them. Only a business that is
 * called "Lanka Traders (demo)", is owned by `ownerId`, and whose other members are all demo
 * placeholders is removed, so a real business is never touched. `keep` newest ones stay.
 * Returns how many were removed. Uses the ADMIN connection.
 */
export async function removeDemoBusinesses(
  admin: postgres.Sql,
  ownerId: string,
  keep = 0,
): Promise<number> {
  const demos = await admin<{ id: string }[]>`
    select o.id::text from organizations o
    where o.name = ${DEMO_NAME}
      and exists (select 1 from memberships m
                  where m.org_id = o.id and m.user_id = ${ownerId} and m.role_key = 'owner')
      and not exists (select 1 from memberships m join users u on u.id = m.user_id
                      where m.org_id = o.id and m.user_id <> ${ownerId}
                        and u.email not like ${DEMO_EMAIL})
    order by o.created_at desc`;
  const remove = demos.slice(keep);
  for (const { id } of remove) {
    await admin.begin(async (tx) => {
      // lets the invoice/quote/time guards release this business's rows (migration 0030)
      await tx`select set_config('obd.deleting_org', ${id}, true)`;
      // children that block their parents ("restrict") go first
      await tx`delete from invoice_payments where org_id = ${id}`;
      await tx`delete from invoices where org_id = ${id}`;
      await tx`delete from quotes where org_id = ${id}`;
      await tx`delete from finance_entries where org_id = ${id}`;
      await tx`delete from projects where org_id = ${id}`;
      await tx`delete from organizations where id = ${id}`;
    });
  }
  // demo teammates who no longer belong to any business
  if (remove.length)
    await admin`delete from users u where u.email like ${DEMO_EMAIL}
      and not exists (select 1 from memberships m where m.user_id = u.id)`;
  return remove.length;
}
