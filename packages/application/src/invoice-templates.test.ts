import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact, updateContact } from "./contacts";
import {
  deleteInvoiceTemplate,
  listInvoiceTemplates,
  saveInvoiceTemplate,
  setDefaultInvoiceTemplate,
} from "./invoice-templates";
import { createInvoice, getInvoice, issueInvoice } from "./invoices";
import { updateTaxSettings } from "./settings";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-10-15";

describe.skipIf(!url)("invoice templates and Sri Lanka tax invoices", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "member");
    const client = await createContact(db, t.owner, t.orgId, {
      name: "Acme Ltd",
      address: "5 Main St, Kandy",
      tin: "987-654-321",
    });
    const draft = (extra: object = {}) =>
      createInvoice(db, t.owner, t.orgId, {
        contactId: client.id,
        dueDate: "2026-11-15",
        lines: [{ description: "Design work", quantity: "1", unitPrice: "10000", taxRate: "18" }],
        ...extra,
      });
    return { ...t, client, draft };
  }

  it("lists the two built-in templates first, and saves your own", async () => {
    const t = await setup();
    const before = await listInvoiceTemplates(db, t.owner, t.orgId);
    expect(before.templates.map((x) => x.key)).toEqual(["standard", "lk_vat"]);
    expect(before.defaultKey).toBe("standard");
    expect(before.canManage).toBe(true);

    const { id } = await saveInvoiceTemplate(db, t.owner, t.orgId, null, {
      name: "Green bill",
      kind: "standard",
      title: "Bill",
      accentColor: "#0a7d5a",
      showLogo: "on",
      showAmountInWords: "on",
      defaultNotes: "Thank you!",
      footer: "Bank: Commercial Bank 1234567890",
    });
    const after = await listInvoiceTemplates(db, t.owner, t.orgId);
    expect(after.templates.find((x) => x.key === id)).toMatchObject({
      name: "Green bill",
      title: "Bill",
      showAmountInWords: true,
      builtIn: false,
    });
    // built-in ones can't be changed or deleted; bad input is refused
    expect(
      await code(
        saveInvoiceTemplate(db, t.owner, t.orgId, "lk_vat", { name: "Mine", kind: "lk_vat" }),
      ),
    ).toBe("VALIDATION");
    expect(await code(deleteInvoiceTemplate(db, t.owner, t.orgId, "standard"))).toBe("VALIDATION");
    expect(
      await code(saveInvoiceTemplate(db, t.owner, t.orgId, null, { name: "X", kind: "standard" })),
    ).toBe("VALIDATION");
    expect(
      await code(
        saveInvoiceTemplate(db, t.owner, t.orgId, null, {
          name: "Bad colour",
          kind: "standard",
          accentColor: "green",
        }),
      ),
    ).toBe("VALIDATION");
    // only people who issue invoices manage templates
    expect(
      (await listInvoiceTemplates(db, t.member, t.orgId).catch(() => null))?.canManage ?? false,
    ).toBe(false);
    expect(
      await code(
        saveInvoiceTemplate(db, t.member, t.orgId, null, { name: "Mine", kind: "standard" }),
      ),
    ).toBe("FORBIDDEN");
  });

  it("starts new invoices with the default template and keeps the chosen one", async () => {
    const t = await setup();
    const { id: tpl } = await saveInvoiceTemplate(db, t.owner, t.orgId, null, {
      name: "Green bill",
      kind: "standard",
      title: "Bill",
    });
    await setDefaultInvoiceTemplate(db, t.owner, t.orgId, tpl);
    const a = await t.draft();
    expect((await getInvoice(db, t.owner, t.orgId, a.id, TODAY)).look.title).toBe("Bill");
    const b = await t.draft({ template: "standard" });
    expect((await getInvoice(db, t.owner, t.orgId, b.id, TODAY)).templateKey).toBe("standard");
    expect(await code(t.draft({ template: "not-a-template" }))).toBe("VALIDATION");
    // deleting the default template: drafts fall back to the standard look, the default resets
    await deleteInvoiceTemplate(db, t.owner, t.orgId, tpl);
    expect((await getInvoice(db, t.owner, t.orgId, a.id, TODAY)).look.key).toBe("standard");
    expect((await listInvoiceTemplates(db, t.owner, t.orgId)).defaultKey).toBe("standard");
  });

  it("issues a Sri Lanka tax invoice only for a VAT registered business, numbered the IRD way", async () => {
    const t = await setup();
    const inv = await t.draft({ template: "lk_vat", supplyDate: "2026-10-10" });
    expect((await getInvoice(db, t.owner, t.orgId, inv.id, TODAY)).taxInvoice).toBe(true);
    // not VAT registered yet
    expect(await code(issueInvoice(db, t.owner, t.orgId, inv.id, { issueDate: TODAY }))).toBe(
      "VALIDATION",
    );
    await updateTaxSettings(db, t.owner, t.orgId, {
      vatRegistered: "on",
      tin: "123 456 789",
      address: "12 Galle Rd, Colombo 3",
      phone: "011 234 5678",
      invoiceSeriesCode: "br03",
    });
    const { number } = await issueInvoice(db, t.owner, t.orgId, inv.id, { issueDate: TODAY });
    expect(number).toBe("26OCT_BR03_00001");

    const issued = await getInvoice(db, t.owner, t.orgId, inv.id, TODAY);
    expect(issued).toMatchObject({
      taxInvoice: true,
      supplyDate: "2026-10-10",
      seller: { tin: "123456789", address: "12 Galle Rd, Colombo 3" },
      buyer: { tin: "987654321", address: "5 Main St, Kandy" },
      tax: "1800.00",
      total: "11800.00",
    });
    expect(issued.look.kind).toBe("lk_vat");
    expect(issued.totalInWords).toBe("Sri Lanka Rupees Eleven Thousand Eight Hundred Only");

    // the next tax invoice continues the running number; a standard one keeps INV- numbering
    const next = await t.draft({ template: "lk_vat" });
    expect((await issueInvoice(db, t.owner, t.orgId, next.id, { issueDate: TODAY })).number).toBe(
      "26OCT_BR03_00002",
    );
    const plain = await t.draft({ template: "standard" });
    expect((await issueInvoice(db, t.owner, t.orgId, plain.id, { issueDate: TODAY })).number).toBe(
      "INV-0001",
    );

    // what was printed never changes when the client is edited later
    await updateContact(db, t.owner, t.orgId, t.client.id, {
      name: "Acme Holdings",
      tin: "111222333",
    });
    expect((await getInvoice(db, t.owner, t.orgId, inv.id, TODAY)).buyer).toMatchObject({
      name: "Acme Ltd",
      tin: "987654321",
    });
  });

  it("keeps an issued invoice's look when its template changes later", async () => {
    const t = await setup();
    const { id: tpl } = await saveInvoiceTemplate(db, t.owner, t.orgId, null, {
      name: "Blue",
      kind: "standard",
      title: "Invoice",
      accentColor: "#1e3a5f",
    });
    const inv = await t.draft({ template: tpl });
    await issueInvoice(db, t.owner, t.orgId, inv.id, { issueDate: TODAY });
    await saveInvoiceTemplate(db, t.owner, t.orgId, tpl, {
      name: "Blue",
      kind: "standard",
      title: "Bill",
      accentColor: "#aa3355",
    });
    const got = await getInvoice(db, t.owner, t.orgId, inv.id, TODAY);
    expect(got.look).toMatchObject({ title: "Invoice", accentColor: "#1e3a5f" });
  });
});
