import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { getInvoice } from "./invoices";
import { createItem, listItems, setItemArchived, updateItem } from "./items";
import type { Actor } from "./organizations";
import { createProject } from "./projects";
import {
  convertQuoteToInvoice,
  createQuote,
  decideQuote,
  deleteQuote,
  getQuote,
  listQuotes,
  sendQuote,
  updateQuote,
} from "./quotes";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const TODAY = "2026-12-05";

describe.skipIf(!url)("quotes and the product list", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup<R extends string>(...roles: R[]) {
    const t = await makeTeam(db, ...roles);
    const client = await createContact(db, t.owner, t.orgId, { name: "Island Foods" });
    const draft = (who: Actor = t.owner, extra: object = {}) =>
      createQuote(db, who, t.orgId, {
        contactId: client.id,
        validUntil: "2026-12-31",
        lines: [
          { description: "Website design", quantity: "1", unitPrice: "150,000", taxRate: "18" },
          { description: "Hosting (months)", quantity: "12", unitPrice: "1,500" },
        ],
        ...extra,
      });
    return { ...t, client, draft };
  }

  it("keeps a product and service list for quick lines", async () => {
    const t = await setup("member");
    const a = await createItem(db, t.owner, t.orgId, {
      name: "Website design",
      unitPrice: "150000",
      taxRate: "18",
      unit: "project",
    });
    await createItem(db, t.owner, t.orgId, {
      name: "Hourly support",
      unitPrice: "3500",
      kind: "service",
    });
    expect(
      await code(createItem(db, t.owner, t.orgId, { name: "website DESIGN", unitPrice: "1" })),
    ).toBe("CONFLICT");
    expect(await code(createItem(db, t.owner, t.orgId, { name: "Bad", unitPrice: "-5" }))).toBe(
      "VALIDATION",
    );
    await updateItem(db, t.owner, t.orgId, a.id, {
      name: "Website design",
      unitPrice: "160000",
      taxRate: "18",
    });
    const list = await listItems(db, t.owner, t.orgId);
    expect(list.items.map((i) => [i.name, i.unitPrice, i.taxRate])).toEqual([
      ["Hourly support", "3500.00", "0"],
      ["Website design", "160000.00", "18"],
    ]);
    expect(list.canManage).toBe(true);
    await setItemArchived(db, t.owner, t.orgId, a.id, true);
    expect((await listItems(db, t.owner, t.orgId)).items).toHaveLength(1);
    expect((await listItems(db, t.owner, t.orgId, { includeArchived: true })).items).toHaveLength(
      2,
    );
    // members can't see invoice things at all, so neither the list
    expect(await code(listItems(db, t.member, t.orgId))).toBe("FORBIDDEN");
  });

  it("writes a draft, sends it with a number, and locks it", async () => {
    const t = await setup();
    const { id } = await t.draft();
    let q = await getQuote(db, t.owner, t.orgId, id, TODAY);
    expect(q).toMatchObject({
      status: "draft",
      number: null,
      subtotal: "168000.00",
      tax: "27000.00",
      total: "195000.00",
    });
    expect(q.canEdit && q.canSend).toBe(true);

    await updateQuote(db, t.owner, t.orgId, id, {
      contactId: t.client.id,
      validUntil: "2026-12-20",
      lines: [{ description: "Website design", quantity: "1", unitPrice: "100000" }],
    });
    expect(await code(sendQuote(db, t.owner, t.orgId, id, { issueDate: "2026-12-25" }))).toBe(
      "VALIDATION",
    );
    expect((await sendQuote(db, t.owner, t.orgId, id, { issueDate: TODAY })).number).toBe(
      "QUO-0001",
    );
    const second = await t.draft();
    expect((await sendQuote(db, t.owner, t.orgId, second.id, { issueDate: TODAY })).number).toBe(
      "QUO-0002",
    );

    q = await getQuote(db, t.owner, t.orgId, id, TODAY);
    expect(q).toMatchObject({
      status: "sent",
      total: "100000.00",
      canEdit: false,
      canInvoice: true,
    });
    expect(
      await code(
        updateQuote(db, t.owner, t.orgId, id, {
          contactId: t.client.id,
          validUntil: "2026-12-20",
          lines: [{ description: "Cheaper", quantity: "1", unitPrice: "1" }],
        }),
      ),
    ).toBe("CONFLICT");
    expect(await code(deleteQuote(db, t.owner, t.orgId, id))).toBe("CONFLICT");
    // past its date and still unanswered: shows as expired
    expect((await getQuote(db, t.owner, t.orgId, id, "2026-12-21")).expired).toBe(true);
    const list = await listQuotes(db, t.owner, t.orgId, "expired", "2026-12-21");
    expect(list.quotes.map((x) => x.id)).toEqual([id]);
  });

  it("records the answer and turns an accepted quote into a draft invoice once", async () => {
    const t = await setup();
    const { id } = await t.draft();
    expect(await code(decideQuote(db, t.owner, t.orgId, id, "accepted"))).toBe("CONFLICT"); // not sent
    await sendQuote(db, t.owner, t.orgId, id, { issueDate: TODAY });
    await decideQuote(db, t.owner, t.orgId, id, "accepted");
    const { invoiceId } = await convertQuoteToInvoice(db, t.owner, t.orgId, id, {
      dueDate: "2027-01-04",
    });
    const inv = await getInvoice(db, t.owner, t.orgId, invoiceId, TODAY);
    expect(inv).toMatchObject({
      status: "draft",
      contactId: t.client.id,
      total: "195000.00",
      dueDate: "2027-01-04",
    });
    expect(inv.lines.map((l) => l.description)).toEqual(["Website design", "Hosting (months)"]);
    const q = await getQuote(db, t.owner, t.orgId, id, TODAY);
    expect(q).toMatchObject({
      status: "accepted",
      invoiceId,
      invoiceNumber: "draft",
      canInvoice: false,
    });
    expect(
      await code(convertQuoteToInvoice(db, t.owner, t.orgId, id, { dueDate: "2027-01-04" })),
    ).toBe("CONFLICT");
    expect(await code(decideQuote(db, t.owner, t.orgId, id, "declined"))).toBe("CONFLICT");

    const other = await t.draft();
    await sendQuote(db, t.owner, t.orgId, other.id, { issueDate: TODAY });
    await decideQuote(db, t.owner, t.orgId, other.id, "declined");
    expect(
      await code(convertQuoteToInvoice(db, t.owner, t.orgId, other.id, { dueDate: "2027-01-04" })),
    ).toBe("CONFLICT");
  });

  it("follows the invoice roles: Project Managers on their projects, Members not at all", async () => {
    const t = await setup("project_manager", "member", "finance_manager");
    const theirs = await createProject(db, t.project_manager, t.orgId, { name: "PM's project" });
    const other = await createProject(db, t.owner, t.orgId, { name: "Other project" });
    const pmQuote = await t.draft(t.project_manager, { projectId: theirs.id });
    expect(await code(t.draft(t.project_manager, { projectId: other.id }))).toBe("FORBIDDEN");
    expect(await code(t.draft(t.member))).toBe("FORBIDDEN");
    // a PM writes drafts but doesn't send them (like issuing invoices)
    expect(
      await code(sendQuote(db, t.project_manager, t.orgId, pmQuote.id, { issueDate: TODAY })),
    ).toBe("FORBIDDEN");
    await sendQuote(db, t.finance_manager, t.orgId, pmQuote.id, { issueDate: TODAY });
    const ownerQuote = await t.draft();
    const pmList = await listQuotes(db, t.project_manager, t.orgId, "all", TODAY);
    expect(pmList.quotes.map((q) => q.id)).toEqual([pmQuote.id]);
    expect(await code(getQuote(db, t.project_manager, t.orgId, ownerQuote.id, TODAY))).toBe(
      "NOT_FOUND",
    );
    expect(await code(listQuotes(db, t.member, t.orgId, "all", TODAY))).toBe("FORBIDDEN");
  });

  it("keeps businesses apart", async () => {
    const a = await setup();
    const b = await setup();
    const { id } = await a.draft();
    expect(await code(getQuote(db, b.owner, b.orgId, id, TODAY))).toBe("NOT_FOUND");
    expect(
      await code(
        createQuote(db, b.owner, b.orgId, {
          contactId: a.client.id,
          validUntil: "2026-12-31",
          lines: [{ description: "x", quantity: "1", unitPrice: "1" }],
        }),
      ),
    ).toBe("VALIDATION");
  });
});
