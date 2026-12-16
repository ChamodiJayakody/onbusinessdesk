import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { getCounter, recordSale, undoSale } from "./counter";
import { listEntries } from "./finance";
import {
  adjustStock,
  getInventory,
  listStockMoves,
  receiveStock,
  setStockSettings,
  stockState,
} from "./inventory";
import { createItem } from "./items";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-12-14";

describe("stock state", () => {
  it("is out at zero, low at or below the warning, else fine", () => {
    expect(stockState(false, 0, 5)).toBe("untracked");
    expect(stockState(true, 0, 5)).toBe("out");
    expect(stockState(true, 5, 5)).toBe("low");
    expect(stockState(true, 6, 5)).toBe("ok");
    expect(stockState(true, 1, null)).toBe("ok");
  });
});

describe.skipIf(!url)("inventory", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("receives, sells, undoes and recounts stock, with the money in the books", async () => {
    const t = await makeTeam(db, "member");
    const supplier = await createContact(db, t.owner, t.orgId, {
      kind: "supplier",
      name: "Sarasavi Books",
    });
    const { id: book } = await createItem(db, t.owner, t.orgId, {
      kind: "product",
      name: "Madol Doova",
      unitPrice: "1250",
    });

    // a new product is counted from the start: nothing in stock, so the counter can't sell it
    expect((await getInventory(db, t.owner, t.orgId)).products[0]?.state).toBe("out");

    await receiveStock(
      db,
      t.owner,
      t.orgId,
      { itemId: book, quantity: "10", supplierId: supplier.id, cost: "8,000" },
      TODAY,
    );
    await setStockSettings(db, t.owner, t.orgId, {
      itemId: book,
      trackStock: "on",
      lowStockAt: "3",
    });
    const expenses = await listEntries(db, t.owner, t.orgId, "expense");
    expect(expenses.entries).toHaveLength(1);
    expect(expenses.entries[0]).toMatchObject({
      description: "Stock in: 10 × Madol Doova",
      amount: "8000.00",
    });

    const sale = await recordSale(db, t.owner, t.orgId, { itemId: book, quantity: "7" }, TODAY);
    let inv = await getInventory(db, t.owner, t.orgId);
    expect(inv.products[0]).toMatchObject({ onHand: 3, state: "low" });
    expect(inv.low).toBe(1);
    expect((await getCounter(db, t.owner, t.orgId, TODAY)).products[0]).toMatchObject({
      stockLeft: 3,
      lowStock: true,
    });

    // can't sell more than is there
    expect(
      await code(recordSale(db, t.owner, t.orgId, { itemId: book, quantity: "4" }, TODAY)),
    ).toBe("CONFLICT");

    await undoSale(db, t.owner, t.orgId, sale.id, TODAY);
    inv = await getInventory(db, t.owner, t.orgId);
    expect(inv.products[0]?.onHand).toBe(10);

    // a recount finds 9 (one damaged)
    expect(
      await adjustStock(
        db,
        t.owner,
        t.orgId,
        { itemId: book, counted: "9", note: "One damaged" },
        TODAY,
      ),
    ).toEqual({ change: -1 });
    expect(
      await code(
        adjustStock(db, t.owner, t.orgId, { itemId: book, counted: "9", note: "" }, TODAY),
      ),
    ).toBe("VALIDATION");

    const moves = await listStockMoves(db, t.owner, t.orgId, { itemId: book });
    expect(moves.map((m) => [m.kind, m.quantity])).toEqual([
      ["adjust", -1],
      ["undo", 7],
      ["sale", -7],
      ["in", 10],
    ]);
    expect(moves[3]).toMatchObject({ supplierName: "Sarasavi Books", cost: "8000.00" });

    // a member needs the Owner to grant stock access
    expect(await code(getInventory(db, t.member, t.orgId))).toBe("FORBIDDEN");
  });
});
