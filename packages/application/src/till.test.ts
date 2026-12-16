import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import {
  discountMinor,
  getCounter,
  getReceipt,
  receiptNumber,
  recordReceipt,
  undoReceipt,
} from "./counter";
import { listEntries } from "./finance";
import { createInvoice, issueInvoice, voidInvoice } from "./invoices";
import { getInventory, receiveStock } from "./inventory";
import { createItem } from "./items";
import { checkNewEmail } from "./profile";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-12-15";

describe("till sums", () => {
  it("reads a discount as an amount or a percentage", () => {
    expect(discountMinor("", 100000n)).toBe(0n);
    expect(discountMinor("500", 100000n)).toBe(50000n);
    expect(discountMinor("1,000.50", 200000n)).toBe(100050n);
    expect(discountMinor("10%", 123456n)).toBe(12346n); // 12345.6 → rounds half up
    expect(discountMinor("12.5 %", 100000n)).toBe(12500n);
    expect(() => discountMinor("2000", 100000n)).toThrow(/more than the sale/);
    expect(() => discountMinor("120%", 100000n)).toThrow(/100%/);
    expect(() => discountMinor("abc", 100000n)).toThrow(/number/);
  });
  it("numbers receipts", () => {
    expect(receiptNumber(1)).toBe("R-000001");
    expect(receiptNumber(1234)).toBe("R-001234");
  });
  it("checks a new sign-in email", () => {
    expect(checkNewEmail("a@b.lk", { email: " New@Shop.LK " })).toBe("new@shop.lk");
    expect(() => checkNewEmail("a@b.lk", { email: "A@B.lk" })).toThrow(/already/);
    expect(() => checkNewEmail("a@b.lk", { email: "nope" })).toThrow(/valid email/);
  });
});

describe.skipIf(!url)("till and stock", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("sells a basket with a discount, gives change, prints and undoes it", async () => {
    const t = await makeTeam(db);
    const { id: tea } = await createItem(db, t.owner, t.orgId, {
      kind: "product",
      name: "Ceylon tea",
      unitPrice: "1000",
    });
    const { id: oil } = await createItem(db, t.owner, t.orgId, {
      kind: "product",
      name: "Coconut oil",
      unitPrice: "500",
      taxRate: "18",
    });
    await receiveStock(db, t.owner, t.orgId, { itemId: tea, quantity: "5" }, TODAY);
    await receiveStock(db, t.owner, t.orgId, { itemId: oil, quantity: "5" }, TODAY);
    const kamal = await createContact(db, t.owner, t.orgId, { name: "Kamal Stores" });

    const sale = await recordReceipt(
      db,
      t.owner,
      t.orgId,
      {
        lines: [
          { itemId: tea, quantity: 2 },
          { itemId: oil, quantity: 1 },
          { itemId: tea, quantity: 1 }, // the same product again joins its line
        ],
        discount: "10%",
        paymentMethod: "cash",
        tendered: "5000",
        contactId: kamal.id,
      },
      TODAY,
    );
    // 3 × 1000 + 590 = 3590; 10 % off = 359 → 3231; change from 5000 = 1769
    expect(sale).toMatchObject({ number: "R-000001", total: "3231.00", change: "1769.00" });

    const r = await getReceipt(db, t.owner, t.orgId, sale.id);
    expect(r.lines).toEqual([
      { name: "Ceylon tea", quantity: 3, unitPrice: "1000.00", total: "3000.00" },
      { name: "Coconut oil", quantity: 1, unitPrice: "590.00", total: "590.00" },
    ]);
    expect(r).toMatchObject({
      subtotal: "3590.00",
      discount: "359.00",
      method: "cash",
      tendered: "5000.00",
      change: "1769.00",
      customer: "Kamal Stores",
    });

    let c = await getCounter(db, t.owner, t.orgId, TODAY);
    expect(c).toMatchObject({ todayTotal: "3231.00", todayItems: 4 });
    expect(c.today[0]).toMatchObject({
      number: "R-000001",
      summary: "3 × Ceylon tea, 1 × Coconut oil",
    });
    expect(c.products.find((p) => p.id === tea)?.stockLeft).toBe(2);
    expect(c.customers.map((x) => x.name)).toEqual(["Kamal Stores"]);
    const income = await listEntries(db, t.owner, t.orgId, "income");
    expect(income.entries.map((e) => e.description)).toEqual([
      "Sold 3 × Ceylon tea, 1 × Coconut oil",
    ]);

    // not enough stock, card with cash received, too little cash: all refused
    expect(
      await code(
        recordReceipt(db, t.owner, t.orgId, { lines: [{ itemId: tea, quantity: 3 }] }, TODAY),
      ),
    ).toBe("CONFLICT");
    expect(
      await code(
        recordReceipt(
          db,
          t.owner,
          t.orgId,
          { lines: [{ itemId: oil, quantity: 1 }], paymentMethod: "card", tendered: "1000" },
          TODAY,
        ),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        recordReceipt(
          db,
          t.owner,
          t.orgId,
          { lines: [{ itemId: oil, quantity: 1 }], tendered: "100" },
          TODAY,
        ),
      ),
    ).toBe("VALIDATION");
    const second = await recordReceipt(
      db,
      t.owner,
      t.orgId,
      { lines: [{ itemId: oil, quantity: 2 }], paymentMethod: "card" },
      TODAY,
    );
    expect(second.number).toBe("R-000002");

    await undoReceipt(db, t.owner, t.orgId, sale.id, TODAY);
    c = await getCounter(db, t.owner, t.orgId, TODAY);
    expect(c).toMatchObject({ todayTotal: "1180.00", todayItems: 2 });
    expect(c.products.find((p) => p.id === tea)?.stockLeft).toBe(5);
    expect((await getReceipt(db, t.owner, t.orgId, sale.id)).undone).toBe(true);
    expect((await listEntries(db, t.owner, t.orgId, "income")).entries).toHaveLength(1);
  });

  it("takes counted products out of stock when an invoice is issued, back when voided", async () => {
    const t = await makeTeam(db);
    const { id: box } = await createItem(db, t.owner, t.orgId, {
      kind: "product",
      name: "Tea box",
      unitPrice: "2000",
    });
    const { id: design } = await createItem(db, t.owner, t.orgId, {
      kind: "service",
      name: "Label design",
      unitPrice: "5000",
    });
    await receiveStock(db, t.owner, t.orgId, { itemId: box, quantity: "10" }, TODAY);
    const client = await createContact(db, t.owner, t.orgId, { name: "Harbour Logistics" });
    const lines = (qty: string) => [
      { description: "Tea box", quantity: qty, unitPrice: "2000", itemId: box },
      { description: "Label design", quantity: "1", unitPrice: "5000", itemId: design },
      { description: "Delivery", quantity: "1", unitPrice: "500" },
    ];
    const onHand = async () =>
      (await getInventory(db, t.owner, t.orgId)).products.find((p) => p.id === box)?.onHand;

    const tooMany = await createInvoice(db, t.owner, t.orgId, {
      contactId: client.id,
      dueDate: "2026-12-31",
      lines: lines("12"),
    });
    expect(await code(issueInvoice(db, t.owner, t.orgId, tooMany.id, { issueDate: TODAY }))).toBe(
      "CONFLICT",
    );
    const half = await createInvoice(db, t.owner, t.orgId, {
      contactId: client.id,
      dueDate: "2026-12-31",
      lines: lines("1.5"),
    });
    expect(await code(issueInvoice(db, t.owner, t.orgId, half.id, { issueDate: TODAY }))).toBe(
      "VALIDATION",
    );
    expect(await onHand()).toBe(10); // refused issues took nothing

    const inv = await createInvoice(db, t.owner, t.orgId, {
      contactId: client.id,
      dueDate: "2026-12-31",
      lines: lines("4"),
    });
    expect(await onHand()).toBe(10); // a draft takes nothing
    await issueInvoice(db, t.owner, t.orgId, inv.id, { issueDate: TODAY });
    expect(await onHand()).toBe(6);
    await voidInvoice(db, t.owner, t.orgId, inv.id, { reason: "Client cancelled" });
    expect(await onHand()).toBe(10);
  });

  it("ignores an item link from another business", async () => {
    const a = await makeTeam(db);
    const b = await makeTeam(db);
    const { id: theirs } = await createItem(db, b.owner, b.orgId, {
      kind: "product",
      name: "Their box",
      unitPrice: "100",
    });
    await receiveStock(db, b.owner, b.orgId, { itemId: theirs, quantity: "3" }, TODAY);
    const client = await createContact(db, a.owner, a.orgId, { name: "Someone" });
    const inv = await createInvoice(db, a.owner, a.orgId, {
      contactId: client.id,
      dueDate: "2026-12-31",
      lines: [{ description: "Box", quantity: "3", unitPrice: "100", itemId: theirs }],
    });
    await issueInvoice(db, a.owner, a.orgId, inv.id, { issueDate: TODAY });
    expect((await getInventory(db, b.owner, b.orgId)).products[0]?.onHand).toBe(3);
  });
});
