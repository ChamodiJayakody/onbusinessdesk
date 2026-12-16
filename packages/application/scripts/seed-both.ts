/**
 * The BOTH demo business: "Island Print & Design (demo)", a print shop in Galle that sells
 * stationery and printed goods over the counter AND does design and print jobs for clients.
 * Products with stock and till sales, services, client projects with tasks and hourly time,
 * invoices that mix design hours with printed goods (the goods come out of stock), quotes, deals,
 * expenses, a bank statement, leave, holidays, onboarding, chat and calendar. Every page shows.
 *
 * Run through seed-demo.ts, which makes all three demo businesses.
 */
import type { Db } from "@obd/db";
import type postgres from "postgres";
import {
  addProjectMember,
  addTaskComment,
  billProjectTime,
  createContact,
  createDeal,
  createEntry,
  createEvent,
  createFollowUp,
  createInvoice,
  createItem,
  createOrganization,
  createProject,
  createQuote,
  createTask,
  decideQuote,
  issueInvoice,
  listCategories,
  logTime,
  moveDeal,
  receiveStock,
  recordPayment,
  recordReceipt,
  sendQuote,
  setProjectRates,
  setStockSettings,
  updateProject,
  updateTimeBilling,
  type Actor,
} from "../src/index";
import {
  approve,
  askLeave,
  bankStatement,
  birthdays,
  dailyChecks,
  department,
  holidays,
  makeTeam,
  say,
  staff,
  type Kit,
} from "./seed-kit";

export const BOTH_NAME = "Island Print & Design (demo)";

const PRODUCTS = [
  {
    name: "A4 paper, 80 gsm ream",
    price: "1850",
    unit: "ream",
    tax: "",
    stock: 60,
    low: 15,
    cost: 1450,
  },
  {
    name: "Business cards, 100",
    price: "2500",
    unit: "box",
    tax: "18",
    stock: 25,
    low: 8,
    cost: 900,
  },
  {
    name: "Self-inking rubber stamp",
    price: "2800",
    unit: "piece",
    tax: "18",
    stock: 12,
    low: 4,
    cost: 1500,
  },
  {
    name: "Printer ink cartridge (black)",
    price: "4200",
    unit: "piece",
    tax: "18",
    stock: 9,
    low: 4,
    cost: 3300,
  },
  { name: "Box file, A4", price: "450", unit: "piece", tax: "", stock: 70, low: 20, cost: 290 },
  {
    name: "Envelopes, A4 (50)",
    price: "900",
    unit: "pack",
    tax: "",
    stock: 30,
    low: 10,
    cost: 600,
  },
  { name: "Printed mug", price: "1600", unit: "piece", tax: "18", stock: 20, low: 6, cost: 700 },
  {
    name: "Wedding card blanks (50)",
    price: "3500",
    unit: "pack",
    tax: "",
    stock: 4,
    low: 5,
    cost: 2400,
  },
  {
    name: "Laminating pouches, A4 (100)",
    price: "2600",
    unit: "pack",
    tax: "",
    stock: 8,
    low: 3,
    cost: 1800,
  },
  {
    name: "Ball pens, box of 50",
    price: "1250",
    unit: "box",
    tax: "",
    stock: 0,
    low: 5,
    cost: 850,
  },
];

const SERVICES = [
  ["Graphic design", "3500", "hour"],
  ["Logo design", "35000", ""],
  ["Wedding card design", "15000", ""],
  ["Banner printing, per sq ft", "180", "sq ft"],
  ["Photocopy, A4 black", "10", "page"],
  ["Colour print, A4", "60", "page"],
] as const;

export async function seedBoth(
  admin: postgres.Sql,
  db: Db,
  owner: Actor,
  day: (n: number) => string,
): Promise<string> {
  const org = await createOrganization(db, owner, {
    name: BOTH_NAME,
    offering: "both",
    primaryColor: "#0f766e",
    secondaryColor: "#134e4a",
  });
  const o = org.id;
  await admin`update organizations set plan_key = 'growth', seat_limit = 15, onboarding_auto = false where id = ${o}`;
  const k: Kit = { admin, db, owner, o, day };
  await updateTimeBilling(db, owner, o, { timeBilling: "hourly" });

  // ---------- people ----------
  type N = "Hasini" | "Kavindu" | "Ishara" | "Lahiru" | "Yasara";
  const t = await makeTeam<N>(k, [
    ["Hasini Wickramasinghe", "admin"],
    ["Kavindu Senanayake", "project_manager"],
    ["Ishara Dissanayake", "member"],
    ["Lahiru Mendis", "member"],
    ["Yasara Abeysekera", "finance_manager"],
  ]);
  const { Hasini, Kavindu, Ishara, Lahiru, Yasara } = t;

  // ---------- clients and suppliers ----------
  const client = (name: string, email: string, phone: string, extra: Record<string, string> = {}) =>
    createContact(db, owner, o, { kind: "client", name, email, phone, ...extra });
  const cafe = await client("Galle Fort Café", "hello@gallefortcafe.lk", "+94 91 224 5566", {
    notes: "Owner: Mrs. Dias.",
  });
  const hotel = await client(
    "Lighthouse Bay Hotel",
    "marketing@lighthousebay.lk",
    "+94 91 223 9900",
    {
      address: "No. 3, Lighthouse Street, Galle",
      tin: "112233445",
    },
  );
  const coop = await client("Southern Tea Co-op", "office@southerntea.lk", "+94 91 228 1234");
  const wedding = await client(
    "Nethmi & Sahan (wedding)",
    "nethmi.sahan@demo.lk",
    "+94 77 889 1122",
  );
  const school = await client("Richmond Junior School", "admin@richmondjr.lk", "+94 91 222 6677", {
    notes: "Term starts in January; exam papers every month.",
  });
  const paperCo = await createContact(db, owner, o, {
    kind: "supplier",
    name: "Lanka Paper Distributors",
    email: "orders@lankapaper.lk",
    phone: "+94 11 244 8800",
  });
  const inkCo = await createContact(db, owner, o, {
    kind: "supplier",
    name: "Colombo Ink & Toner",
    email: "sales@cmbink.lk",
    phone: "+94 11 259 4400",
  });

  // ---------- price list and stock ----------
  const id: Record<string, string> = {};
  for (const p of PRODUCTS) {
    const { id: itemId } = await createItem(db, owner, o, {
      kind: "product",
      name: p.name,
      unitPrice: p.price,
      unit: p.unit,
      taxRate: p.tax,
    });
    id[p.name] = itemId;
    await setStockSettings(db, owner, o, { itemId, trackStock: "on", lowStockAt: String(p.low) });
    if (p.stock > 0)
      await receiveStock(
        db,
        Hasini,
        o,
        {
          itemId,
          quantity: String(p.stock),
          supplierId: /ink/i.test(p.name) ? inkCo.id : paperCo.id,
          cost: String(p.stock * p.cost),
          movedOn: day(-18),
          note: "Opening stock",
        },
        day(-18),
      );
  }
  for (const [name, price, unit] of SERVICES)
    await createItem(db, owner, o, {
      kind: "service",
      name,
      unitPrice: price,
      unit,
      taxRate: "18",
    });

  // ---------- the shop counter: ten days of walk-in sales ----------
  const baskets: [string, number][][] = [
    [["A4 paper, 80 gsm ream", 1]],
    [
      ["Box file, A4", 3],
      ["Envelopes, A4 (50)", 1],
    ],
    [["Business cards, 100", 1]],
    [["Printed mug", 2]],
    [
      ["A4 paper, 80 gsm ream", 2],
      ["Box file, A4", 2],
    ],
    [["Self-inking rubber stamp", 1]],
    [["Printer ink cartridge (black)", 1]],
    [["Laminating pouches, A4 (100)", 1]],
  ];
  let n = 0;
  for (let d = -9; d <= 0; d++) {
    if (new Date(`${day(d)}T00:00:00Z`).getUTCDay() === 0) continue;
    for (let i = 0; i < (d === 0 ? 4 : 3 + (Math.abs(d) % 3)); i++, n++) {
      const basket = baskets[n % baskets.length]!;
      await recordReceipt(
        db,
        n % 2 ? Hasini : owner,
        o,
        {
          lines: basket.map(([name, quantity]) => ({ itemId: id[name], quantity })),
          paymentMethod: ["cash", "card", "cash", "online"][n % 4],
          discount: n % 7 === 5 ? "10%" : "",
          contactId: n % 9 === 4 ? school.id : "",
        },
        day(d),
      ).catch(() => undefined);
    }
  }
  await admin`update counter_receipts set created_at = (sold_on::timestamp + interval '9 hours' + (seq % 8) * interval '67 minutes') at time zone 'Asia/Colombo' where org_id = ${o} and sold_on < ${day(0)}`;

  // ---------- client jobs ----------
  const project = async (
    name: string,
    clientId: string,
    start: number,
    due: number,
    description: string,
    members: Actor[],
    status?: "completed" | "on_hold",
  ) => {
    const p = await createProject(db, owner, o, {
      name,
      clientId,
      startDate: day(start),
      dueDate: day(due),
      description,
    });
    for (const m of [owner, ...members])
      await addProjectMember(db, owner, o, p.id, m.userId).catch(() => undefined);
    if (status)
      await updateProject(db, owner, o, p.id, {
        name,
        clientId,
        startDate: day(start),
        dueDate: day(due),
        description,
        status,
      });
    return p.id;
  };
  const menu = await project(
    "Café menu redesign",
    cafe.id,
    -14,
    10,
    "New menu boards and table menus for the café, in English and Sinhala.",
    [Kavindu, Ishara],
  );
  const cards = await project(
    "Wedding cards: Nethmi & Sahan",
    wedding.id,
    -10,
    6,
    "200 invitation cards, envelopes and thank-you cards. Gold foil on the names.",
    [Ishara, Lahiru],
  );
  const signage = await project(
    "Hotel signage and brochures",
    hotel.id,
    -25,
    20,
    "Room signs, pool rules board and a tri-fold brochure for the front desk.",
    [Kavindu, Ishara, Lahiru],
  );
  const report = await project(
    "Annual report printing",
    coop.id,
    -40,
    -5,
    "48-page annual report, 300 copies, saddle stitched.",
    [Kavindu, Lahiru],
    "completed",
  );
  await setProjectRates(db, owner, o, menu, { rate: "3500" });
  await setProjectRates(db, owner, o, signage, {
    rate: "3500",
    people: { [Kavindu.userId]: "4500" },
  });
  await setProjectRates(db, owner, o, cards, { rate: "3000" });

  type T = [
    project: string,
    title: string,
    status: string,
    priority: string,
    who: Actor[],
    due: number | null,
    estimate: string,
    by: Actor,
    comment?: [Actor, string],
  ];
  const tasks: T[] = [
    [menu, "Collect the dish list and prices", "done", "medium", [Kavindu], -9, "2h", owner],
    [
      menu,
      "Menu board layout, two options",
      "in_review",
      "high",
      [Ishara],
      1,
      "6h",
      Kavindu,
      [Ishara, "Both options are on the shared drive."],
    ],
    [
      menu,
      "Sinhala translation check",
      "todo",
      "medium",
      [owner],
      3,
      "1h",
      Kavindu,
      [Kavindu, "Can you check the Sinhala before we print?"],
    ],
    [menu, "Print and laminate table menus", "todo", "low", [Lahiru], 8, "3h", Kavindu],
    [
      cards,
      "Card design with gold foil names",
      "done",
      "high",
      [Ishara],
      -4,
      "5h",
      owner,
      [owner, "The client loved it. Approved!"],
    ],
    [cards, "Print 200 cards and envelopes", "in_progress", "high", [Lahiru], 2, "4h", owner],
    [cards, "Thank-you cards", "todo", "medium", [Ishara], 5, "2h", owner],
    [signage, "Room number signs (40)", "in_progress", "medium", [Lahiru], 7, "6h", Kavindu],
    [signage, "Pool rules board artwork", "todo", "medium", [Ishara], 0, "2h", Kavindu],
    [
      signage,
      "Brochure copy from the hotel",
      "todo",
      "urgent",
      [owner],
      -1,
      "1h",
      Kavindu,
      [Kavindu, "The hotel still hasn't sent the text. Can you call them?"],
    ],
    [signage, "Brochure design", "todo", "high", [Ishara], 12, "8h", Kavindu],
    [report, "Typeset 48 pages", "done", "high", [Kavindu], -20, "12h", owner],
    [report, "Print and bind 300 copies", "done", "high", [Lahiru], -8, "10h", Kavindu],
  ];
  const made: { id: string; who: Actor[]; status: string; estimate: string }[] = [];
  for (const [p, title, status, priority, who, due, estimate, by, comment] of tasks) {
    const task = await createTask(db, by, o, p, {
      title,
      status,
      priority,
      estimate,
      dueDate: due === null ? null : day(due),
      reporterId: by.userId,
      assigneeIds: who.map((w) => w.userId),
    });
    if (comment) await addTaskComment(db, comment[0], o, task.id, comment[1]);
    made.push({ id: task.id, who, status, estimate });
  }
  let m = 0;
  for (const tk of made) {
    if (tk.status === "todo") continue;
    for (const who of tk.who) {
      const hours = parseInt(tk.estimate) * (tk.status === "done" ? 0.9 : 0.4);
      for (let left = Math.round(hours * 60); left > 0; m++) {
        const minutes = Math.min(left, [120, 90, 60][m % 3]!);
        left -= minutes;
        await logTime(db, who, o, {
          taskId: tk.id,
          date: day(-((m * 2) % 12) - 1),
          duration: minutes,
          note: ["Design work", "Printing", "Client changes", ""][m % 4],
          billable: "on",
        }).catch(() => undefined);
      }
    }
  }
  await billProjectTime(db, Yasara, o, menu, { dueDate: day(20), taxRate: "18" }).catch(
    () => undefined,
  );

  // ---------- invoices: design hours and printed goods together ----------
  const product = (name: string, quantity: number) => {
    const p = PRODUCTS.find((x) => x.name === name)!;
    return {
      description: name,
      quantity: String(quantity),
      unitPrice: p.price,
      taxRate: p.tax,
      itemId: id[name],
    };
  };
  const service = (description: string, quantity: string, unitPrice: string) => ({
    description,
    quantity,
    unitPrice,
    taxRate: "18",
  });
  const invoice = async (
    contactId: string,
    projectId: string | undefined,
    due: number,
    lines: Record<string, unknown>[],
    issue?: number,
    paid?: [share: number, offset: number][],
  ) => {
    const inv = await createInvoice(db, Yasara, o, {
      contactId,
      projectId,
      dueDate: day(due),
      notes: "Thank you! Bank: Sampath Bank Galle, A/C 1122334455 (demo).",
      lines,
    });
    if (issue !== undefined) await issueInvoice(db, Yasara, o, inv.id, { issueDate: day(issue) });
    const [row] = await admin<
      { total: bigint }[]
    >`select total_minor total from invoices where id = ${inv.id}`;
    const total = Number(row?.total ?? 0n);
    for (const [share, offset] of paid ?? [])
      await recordPayment(db, Yasara, o, inv.id, {
        paymentDate: day(offset),
        amount: (Math.round(total * share) / 100).toFixed(2),
        method: "bank_transfer",
        reference: `SLIP-${Math.abs(offset)}`,
      });
  };
  await invoice(
    coop.id,
    report,
    -15,
    [
      service("Typesetting, 48 pages", "1", "48000"),
      service("Printing and binding, 300 copies", "300", "520"),
    ],
    -25,
    [[1, -10]],
  );
  await invoice(
    wedding.id,
    cards,
    5,
    [
      service("Wedding card design", "1", "15000"),
      product("Wedding card blanks (50)", 4),
      product("Envelopes, A4 (50)", 4),
    ],
    -6,
    [[0.5, -6]],
  );
  await invoice(hotel.id, signage, -3, [service("Signage design (deposit)", "1", "40000")], -33);
  await invoice(
    school.id,
    undefined,
    12,
    [
      product("A4 paper, 80 gsm ream", 10),
      product("Box file, A4", 20),
      service("Photocopy, exam papers", "2400", "10"),
    ],
    -3,
  );
  await invoice(hotel.id, signage, 30, [
    product("Printed mug", 12),
    service("Brochure printing, 500", "500", "95"),
  ]);

  // ---------- quotes ----------
  const q1 = await createQuote(db, Yasara, o, {
    contactId: hotel.id,
    projectId: signage,
    validUntil: day(14),
    notes: "Prices valid for 14 days. 50% advance.",
    lines: [
      service("Tri-fold brochure design", "1", "25000"),
      service("Brochure printing, 1000", "1000", "85"),
    ],
  });
  await sendQuote(db, Yasara, o, q1.id, { issueDate: day(-4) });
  const q2 = await createQuote(db, Yasara, o, {
    contactId: school.id,
    validUntil: day(30),
    lines: [service("Report cards printing, 600", "600", "45"), product("Box file, A4", 30)],
  });
  await sendQuote(db, Yasara, o, q2.id, { issueDate: day(-2) });
  await decideQuote(db, Yasara, o, q2.id, "accepted");

  // ---------- money in and out ----------
  const cats = async (kind: "income" | "expense") =>
    Object.fromEntries((await listCategories(db, owner, o, kind)).map((c) => [c.name, c.id]));
  const exp = await cats("expense");
  const cat = (...names: string[]) =>
    names.map((x) => exp[x]).find(Boolean) ?? Object.values(exp)[0];
  for (const mo of [0, 30, 60]) {
    for (const [description, amount, off, c] of [
      ["Shop rent, Church Street", "65000.00", -mo - 1, cat("Rent", "Office rent")],
      ["Electricity bill", String(21000 + mo * 33) + ".00", -mo - 6, cat("Utilities")],
      ["Staff salaries", "245000.00", -mo - 2, cat("Salaries", "Wages")],
      ["Printer maintenance contract", "12500.00", -mo - 10, cat("Repairs", "Equipment")],
    ] as const)
      await createEntry(db, Yasara, o, "expense", {
        entryDate: day(off),
        amount,
        description,
        categoryId: c,
      });
  }
  await createEntry(db, Yasara, o, "expense", {
    entryDate: day(-12),
    amount: "18500.00",
    description: "Gold foil roll for wedding cards",
    categoryId: cat("Materials", "Supplies"),
    projectId: cards,
  });

  // ---------- deals and follow-ups ----------
  const d1 = await createDeal(db, Kavindu, o, {
    title: "Christmas hampers labels and boxes",
    contactId: hotel.id,
    value: "185000",
    source: "repeat",
    nextStep: "Send samples",
    followUpDate: day(1),
    ownerId: owner.userId,
  });
  await moveDeal(db, Kavindu, o, d1.id, { stage: "proposal" });
  await createDeal(db, owner, o, {
    title: "School exam papers for 2027",
    contactId: school.id,
    value: "420000",
    source: "repeat",
    expectedCloseDate: day(25),
  });
  await createDeal(db, Hasini, o, {
    title: "Shop signboard",
    leadName: "Unawatuna Surf School",
    leadPhone: "077 991 2233",
    value: "65000",
    source: "walk_in",
    followUpDate: day(0),
  });
  await createFollowUp(db, Kavindu, o, {
    title: "Show the café the two menu options",
    kind: "meeting",
    dueDate: day(1),
    dueTime: "11:00",
    contactId: cafe.id,
    assigneeId: owner.userId,
  });

  // ---------- people and HR ----------
  const closed = await holidays(k);
  await department(k, "projects", "Design studio", Kavindu);
  await department(k, "sales", "Shop counter", Hasini);
  await department(k, "logistics", "Stock room", Hasini);
  await department(k, "finance", "Accounts", Yasara);
  await staff(k, [
    [owner, "Owner", null, null, -7 * 365],
    [Hasini, "Shop Manager", "Shop counter", owner, -4 * 365],
    [Kavindu, "Studio Lead", "Design studio", owner, -3 * 365],
    [Ishara, "Graphic Designer", "Design studio", Kavindu, -500],
    [Lahiru, "Print Operator", "Design studio", Kavindu, -200],
    [Yasara, "Accounts Officer", "Accounts", owner, -2 * 365, "part_time"],
  ]);
  const away = await askLeave(k, closed, Ishara, "annual", 0, 1, { reason: "Exam at university" });
  await approve(k, Kavindu, away.id);
  await askLeave(k, closed, Kavindu, "annual", 6, 3, { reason: "Family trip to Jaffna" }); // waits for the owner
  await askLeave(k, closed, Hasini, "casual", 2, 1, { halfDay: "pm" }); // waits for the owner
  await birthdays(k, [[Lahiru, 1]]);

  // ---------- calendar and chat ----------
  const event = (by: Actor, input: Record<string, unknown>) =>
    createEvent(db, by, o, input).catch(() => undefined);
  await event(Kavindu, {
    title: "Café menu presentation",
    startDate: day(1),
    startTime: "11:00",
    endTime: "12:00",
    projectId: menu,
    contactId: cafe.id,
    attendeeIds: [owner.userId, Kavindu.userId, Ishara.userId],
  });
  await event(owner, {
    title: "Paper delivery",
    startDate: day(0),
    startTime: "10:00",
    endTime: "10:30",
    visibility: "everyone",
  });
  await event(Lahiru, {
    title: "Wedding card collection",
    startDate: day(6),
    startTime: "16:00",
    endTime: "16:30",
    projectId: cards,
    visibility: "everyone",
  });
  const DAY = 24 * 60;
  await say(
    k,
    owner,
    "general",
    "Ayubowan team! Big week: wedding cards and the hotel signs.",
    2 * DAY + 100,
  );
  await say(
    k,
    Hasini,
    "general",
    "Ball pens are finished, I've put them on the order list.",
    DAY + 300,
  );
  await say(k, Lahiru, `p-${cards}`, "Gold foil test print came out well 👌", DAY + 60);
  await say(k, Ishara, `p-${cards}`, "Great, starting the full run after lunch.", DAY + 30);
  await say(k, Kavindu, `p-${signage}`, "Still waiting on the brochure text from the hotel.", 200);
  await say(k, Yasara, `dm-${owner.userId}`, "The hotel's deposit invoice is now overdue.", 70);

  await bankStatement(k, "Sampath Bank Galle", [
    { d: -4, t: "CASH DEPOSIT GALLE", in: 64500 },
    { d: -2, t: "SERVICE CHARGE", out: 75 },
  ]);

  await admin`update organizations set onboarding_auto = true where id = ${o}`;
  await dailyChecks(k);
  return o;
}
