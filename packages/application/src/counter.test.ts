import { createDb, memberPermissionGrants, withTenant, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCounter, recordSale, saleTotalMinor, undoSale } from "./counter";
import { listEntries } from "./finance";
import { receiveStock } from "./inventory";
import { createItem } from "./items";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-12-13";

describe("sale totals", () => {
  it("adds tax and rounds half up", () => {
    expect(saleTotalMinor(125000n, 3, 0)).toBe(375000n);
    expect(saleTotalMinor(1000n, 1, 1800)).toBe(1180n);
    expect(saleTotalMinor(333n, 1, 1500)).toBe(383n); // 49.95 → 50
  });
});

describe.skipIf(!url)("sales counter", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("records a sale with its income, counts it, and undoes it", async () => {
    const t = await makeTeam(db, "member");
    const { id: book } = await createItem(db, t.owner, t.orgId, {
      kind: "product",
      name: "Madol Doova",
      unitPrice: "1250",
    });
    await createItem(db, t.owner, t.orgId, {
      kind: "service",
      name: "Gift wrap",
      unitPrice: "100",
    });
    // a product is sold only from stock that's in Inventory
    expect(await code(recordSale(db, t.owner, t.orgId, { itemId: book }, TODAY))).toBe("CONFLICT");
    await receiveStock(db, t.owner, t.orgId, { itemId: book, quantity: "10" }, TODAY);

    // a member sells only once the Owner gives them the counter
    expect(await code(recordSale(db, t.member, t.orgId, { itemId: book }, TODAY))).toBe(
      "FORBIDDEN",
    );
    await withTenant(db, { orgId: t.orgId, userId: t.owner.userId }, (tx) =>
      tx.insert(memberPermissionGrants).values({
        orgId: t.orgId,
        userId: t.member.userId,
        permissionKey: "sales.sale.record",
        grantedBy: t.owner.userId,
      }),
    );
    const sale = await recordSale(db, t.member, t.orgId, { itemId: book, quantity: "3" }, TODAY);
    expect(sale.total).toBe("3750.00");
    await recordSale(db, t.owner, t.orgId, { itemId: book }, TODAY);

    const c = await getCounter(db, t.member, t.orgId, TODAY);
    expect(c.products.map((p) => p.name)).toEqual(["Madol Doova"]); // products only
    expect(c.products[0]).toMatchObject({ price: "1250.00", soldToday: 4, soldAllTime: 4 });
    expect(c).toMatchObject({ todayTotal: "5000.00", todayItems: 4 });
    // the member may undo their own sale, not the owner's
    expect(c.today.map((s) => s.canUndo)).toEqual([false, true]);

    const income = await listEntries(db, t.owner, t.orgId, "income");
    expect(income.entries.map((e) => e.description).sort()).toEqual([
      "Sold 1 × Madol Doova",
      "Sold 3 × Madol Doova",
    ]);

    const ownersSale = c.today[0]!.id;
    expect(await code(undoSale(db, t.member, t.orgId, ownersSale, TODAY))).toBe("FORBIDDEN");
    await undoSale(db, t.member, t.orgId, sale.id, TODAY);
    expect(await code(undoSale(db, t.member, t.orgId, sale.id, TODAY))).toBe("NOT_FOUND");
    const after = await getCounter(db, t.owner, t.orgId, TODAY);
    expect(after).toMatchObject({ todayTotal: "1250.00", todayItems: 1 });
    expect((await listEntries(db, t.owner, t.orgId, "income")).entries).toHaveLength(1);

    expect(
      await code(recordSale(db, t.owner, t.orgId, { itemId: book, quantity: "0" }, TODAY)),
    ).toBe("VALIDATION");
  });
});
