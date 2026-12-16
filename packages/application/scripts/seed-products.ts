/**
 * The PRODUCTS demo business: "Lakpura Hardware (demo)", a hardware and paint shop in Kandy.
 * A price list of products with stock (some running low, one out), suppliers and deliveries,
 * two weeks of till sales (baskets, discounts, cash and card, the odd customer), trade customers
 * on credit with invoices that take stock out, quotes, deals, expenses, a bank statement, a
 * Cashier and a Storekeeper (custom roles), leave, holidays, onboarding, chat and calendar.
 * It sells products only, so the menus hide projects, tasks and timesheets.
 *
 * Run through seed-demo.ts, which makes all three demo businesses.
 */
import type { Db } from "@obd/db";
import type postgres from "postgres";
import {
  createContact,
  createCustomRole,
  createDeal,
  createEntry,
  createEvent,
  createFollowUp,
  createInvoice,
  createItem,
  createOrganization,
  createQuote,
  decideQuote,
  getOnboarding,
  issueInvoice,
  listCategories,
  moveDeal,
  receiveStock,
  recordPayment,
  recordReceipt,
  saveInvoiceTemplate,
  sendQuote,
  setOnboardingStepDone,
  setStockSettings,
  startOnboarding,
  undoReceipt,
  updateTaxSettings,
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

export const PRODUCTS_NAME = "Lakpura Hardware (demo)";

type P = {
  name: string;
  price: string;
  unit: string;
  tax: string;
  stock: number;
  low: number;
  cost: number;
};

/** The shop's products: price, starting stock, warning level and what a unit costs to buy. */
const PRODUCTS: P[] = [
  {
    name: "Cement, 50 kg bag",
    price: "2450",
    unit: "bag",
    tax: "",
    stock: 120,
    low: 30,
    cost: 2150,
  },
  { name: "Wall putty, 5 kg", price: "2200", unit: "tub", tax: "", stock: 26, low: 8, cost: 1750 },
  {
    name: "Tile adhesive, 20 kg",
    price: "2900",
    unit: "bag",
    tax: "",
    stock: 40,
    low: 6,
    cost: 2350,
  },
  {
    name: "Emulsion paint, white 4 L",
    price: "6800",
    unit: "tin",
    tax: "18",
    stock: 22,
    low: 6,
    cost: 5100,
  },
  {
    name: "Enamel paint, 1 L",
    price: "1950",
    unit: "tin",
    tax: "18",
    stock: 40,
    low: 10,
    cost: 1450,
  },
  {
    name: "Paint brush, 3 inch",
    price: "380",
    unit: "piece",
    tax: "",
    stock: 60,
    low: 15,
    cost: 240,
  },
  { name: "Paint roller set", price: "1450", unit: "set", tax: "", stock: 10, low: 5, cost: 1000 },
  {
    name: "Roofing sheet, 8 ft",
    price: "3900",
    unit: "sheet",
    tax: "",
    stock: 60,
    low: 10,
    cost: 3200,
  },
  {
    name: "PVC pipe, 1/2 inch 3 m",
    price: "650",
    unit: "length",
    tax: "",
    stock: 80,
    low: 20,
    cost: 470,
  },
  { name: "Wire nails, 1 kg", price: "520", unit: "pack", tax: "", stock: 45, low: 12, cost: 380 },
  {
    name: "Wood screws, box of 100",
    price: "780",
    unit: "box",
    tax: "",
    stock: 30,
    low: 8,
    cost: 520,
  },
  { name: "Claw hammer", price: "1650", unit: "piece", tax: "18", stock: 12, low: 4, cost: 1150 },
  {
    name: "Measuring tape, 5 m",
    price: "950",
    unit: "piece",
    tax: "18",
    stock: 16,
    low: 5,
    cost: 600,
  },
  {
    name: "Electric wire 1.5 mm, 100 m",
    price: "16500",
    unit: "roll",
    tax: "18",
    stock: 6,
    low: 3,
    cost: 13200,
  },
  { name: "LED bulb, 9 W", price: "480", unit: "piece", tax: "18", stock: 90, low: 25, cost: 310 },
  {
    name: "Light switch, single",
    price: "420",
    unit: "piece",
    tax: "18",
    stock: 50,
    low: 15,
    cost: 260,
  },
  { name: "Padlock, 50 mm", price: "1250", unit: "piece", tax: "18", stock: 10, low: 4, cost: 820 },
  {
    name: "Water tank, 1000 L",
    price: "38500",
    unit: "tank",
    tax: "18",
    stock: 2,
    low: 2,
    cost: 31000,
  },
];

export async function seedProducts(
  admin: postgres.Sql,
  db: Db,
  owner: Actor,
  day: (n: number) => string,
): Promise<string> {
  const org = await createOrganization(db, owner, {
    name: PRODUCTS_NAME,
    offering: "products",
    primaryColor: "#9a3412",
    secondaryColor: "#1c1917",
  });
  const o = org.id;
  await admin`update organizations set plan_key = 'growth', seat_limit = 15, onboarding_auto = false where id = ${o}`;
  const k: Kit = { admin, db, owner, o, day };

  // ---------- roles and people ----------
  const cashierRole = await createCustomRole(db, owner, o, {
    name: "Cashier",
    description: "Sells at the counter and checks stock. No money totals.",
    permissions: {
      "sales.sale.record": "ALL",
      "logistics.stock.read": "ALL",
      "iam.member.read": "ALL",
      "hr.staff.read": "ALL",
      // chat and the calendar go with seeing tasks (of projects they're on: none here)
      "project.task.read": "PROJ",
    },
  });
  const storeRole = await createCustomRole(db, owner, o, {
    name: "Storekeeper",
    description: "Receives deliveries, counts stock and looks after suppliers.",
    permissions: {
      "logistics.stock.read": "ALL",
      "logistics.stock.manage": "ALL",
      "sales.sale.record": "ALL",
      "crm.contact.read": "ALL",
      "iam.member.read": "ALL",
      "hr.staff.read": "ALL",
      // chat and the calendar go with seeing tasks (of projects they're on: none here)
      "project.task.read": "PROJ",
    },
  });
  type N = "Ruwan" | "Sanduni" | "Mahesh" | "Chathuri" | "Pradeep" | "Nadeesha";
  const t = await makeTeam<N>(k, [
    ["Ruwan Bandara", "admin"],
    ["Sanduni Herath", `custom:${cashierRole}`],
    ["Nadeesha Gunawardena", `custom:${cashierRole}`],
    ["Mahesh Kumara", `custom:${storeRole}`],
    ["Chathuri Wijesinghe", "finance_manager"],
    ["Pradeep Rathnayake", "member"],
  ]);
  const { Ruwan, Sanduni, Nadeesha, Mahesh, Chathuri, Pradeep } = t;

  // ---------- suppliers and trade customers ----------
  const supplier = (name: string, email: string, phone: string, notes?: string) =>
    createContact(db, owner, o, { kind: "supplier", name, email, phone, notes });
  const cementCo = await supplier(
    "Lanka Cement Distributors",
    "orders@lcd.lk",
    "+94 11 245 6600",
    "Delivers Tuesdays and Fridays.",
  );
  const paints = await supplier(
    "Ceylon Paints Wholesale",
    "sales@ceylonpaints.lk",
    "+94 11 278 1200",
  );
  const metals = await supplier(
    "Kandy Hardware Importers",
    "info@kandyhw.lk",
    "+94 81 223 4500",
    "30 days credit.",
  );
  const electric = await supplier(
    "Metro Electricals Wholesale",
    "orders@metroelec.lk",
    "+94 11 269 3300",
  );
  const tanks = await supplier(
    "Hill Country Plastics",
    "dispatch@hcplastics.lk",
    "+94 81 247 8800",
  );
  const client = (name: string, email: string, phone: string, extra: Record<string, string> = {}) =>
    createContact(db, owner, o, { kind: "client", name, email, phone, ...extra });
  const sirisena = await client(
    "Sirisena Constructions",
    "accounts@sirisenacon.lk",
    "+94 81 222 1188",
    {
      address: "No. 18, Peradeniya Road, Kandy",
      tin: "104567321",
      notes: "Trade account, 30 days. Usually orders cement in bulk.",
    },
  );
  const coop = await client("Kandy Builders Co-op", "office@kbcoop.lk", "+94 81 238 4040", {
    notes: "Pays by cheque at month end.",
  });
  const hilltop = await client(
    "Hilltop Hotel (maintenance)",
    "maintenance@hilltophotel.lk",
    "+94 81 220 9090",
  );
  const perera = await client(
    "Perera & Sons Contractors",
    "perera.sons@demo.lk",
    "+94 77 345 1212",
  );
  const greenLeaf = await client("Green Leaf Housing", "projects@greenleaf.lk", "+94 11 255 7070", {
    address: "No. 7, Temple Road, Colombo 10",
    tin: "109876543",
  });
  const walkInRegular = await client("Mr. Ajith Fernando", "", "+94 71 456 7890", {
    notes: "Regular customer, building his house.",
  });

  // ---------- products, stock and deliveries ----------
  const id: Record<string, string> = {};
  const supplierFor = (n: string) =>
    /cement|putty|adhesive/i.test(n)
      ? cementCo.id
      : /paint|brush|roller/i.test(n)
        ? paints.id
        : /wire|bulb|switch/i.test(n)
          ? electric.id
          : /tank|pvc/i.test(n)
            ? tanks.id
            : metals.id;
  for (const p of PRODUCTS) {
    const { id: itemId } = await createItem(db, owner, o, {
      kind: "product",
      name: p.name,
      unitPrice: p.price,
      unit: p.unit,
      taxRate: p.tax,
    });
    id[p.name] = itemId;
    // the opening delivery three weeks ago
    await receiveStock(
      db,
      Mahesh,
      o,
      {
        itemId,
        quantity: String(p.stock),
        supplierId: supplierFor(p.name),
        cost: String(p.stock * p.cost),
        movedOn: day(-21),
        note: "Opening stock",
      },
      day(-21),
    );
    await setStockSettings(db, owner, o, { itemId, trackStock: "on", lowStockAt: String(p.low) });
  }
  // a top-up last week
  for (const [n, q] of [
    ["Cement, 50 kg bag", 60],
    ["LED bulb, 9 W", 40],
    ["Emulsion paint, white 4 L", 10],
  ] as const) {
    const p = PRODUCTS.find((x) => x.name === n)!;
    await receiveStock(
      db,
      Mahesh,
      o,
      {
        itemId: id[n]!,
        quantity: String(q),
        supplierId: supplierFor(n),
        cost: String(q * p.cost),
        movedOn: day(-6),
      },
      day(-6),
    );
  }
  // two delivery-only services the shop charges for
  await createItem(db, owner, o, {
    kind: "service",
    name: "Delivery within Kandy",
    unitPrice: "1500",
    unit: "trip",
    taxRate: "",
  });
  await createItem(db, owner, o, {
    kind: "service",
    name: "Paint colour mixing",
    unitPrice: "350",
    unit: "tin",
    taxRate: "",
  });

  // ---------- two weeks at the till ----------
  const baskets: [string, number][][] = [
    [
      ["LED bulb, 9 W", 4],
      ["Light switch, single", 2],
    ],
    [["Cement, 50 kg bag", 5]],
    [
      ["Paint brush, 3 inch", 2],
      ["Enamel paint, 1 L", 1],
    ],
    [
      ["Wire nails, 1 kg", 2],
      ["Claw hammer", 1],
    ],
    [["PVC pipe, 1/2 inch 3 m", 6]],
    [
      ["Emulsion paint, white 4 L", 2],
      ["Paint roller set", 1],
      ["Paint brush, 3 inch", 1],
    ],
    [["Padlock, 50 mm", 1]],
    [
      ["Wood screws, box of 100", 1],
      ["Measuring tape, 5 m", 1],
    ],
    [["Wall putty, 5 kg", 2]],
    [
      ["Roofing sheet, 8 ft", 4],
      ["Wire nails, 1 kg", 1],
    ],
    [["LED bulb, 9 W", 6]],
    [["Tile adhesive, 20 kg", 3]],
  ];
  const cashiers = [Sanduni, Nadeesha, Sanduni, owner];
  const methods = ["cash", "cash", "card", "cash", "online", "cash", "card"];
  let n = 0;
  let undoMe: { id: string; by: Actor } | null = null;
  for (let d = -13; d <= 0; d++) {
    const date = day(d);
    if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) continue; // closed on Sundays
    const count = d === 0 ? 7 : 5 + (Math.abs(d) % 4);
    for (let i = 0; i < count; i++, n++) {
      const basket = baskets[n % baskets.length]!;
      const method = methods[n % methods.length]!;
      const by = cashiers[n % cashiers.length]!;
      try {
        const r = await recordReceipt(
          db,
          by,
          o,
          {
            lines: basket.map(([name, quantity]) => ({ itemId: id[name], quantity })),
            paymentMethod: method,
            discount: n % 9 === 4 ? "5%" : n % 13 === 6 ? "100" : "",
            tendered: method === "cash" && n % 3 === 0 ? "20000" : "",
            contactId: n % 11 === 3 ? walkInRegular.id : n % 17 === 8 ? perera.id : "",
          },
          date,
        );
        if (d === 0 && i === 2) undoMe = { id: r.id, by };
      } catch {
        // ran out of something: the till refuses, just like in the shop
      }
    }
  }
  await admin`update counter_receipts set created_at = (sold_on::timestamp + interval '8 hours 30 minutes' + (seq % 9) * interval '61 minutes') at time zone 'Asia/Colombo' where org_id = ${o} and sold_on < ${day(0)}`;
  // a slip of the finger this morning, taken back
  if (undoMe) await undoReceipt(db, undoMe.by, o, undoMe.id, day(0));

  // ---------- trade invoices (they take stock out when issued) ----------
  const line = (name: string, quantity: number) => {
    const p = PRODUCTS.find((x) => x.name === name)!;
    return {
      description: name,
      quantity: String(quantity),
      unitPrice: p.price,
      taxRate: p.tax,
      itemId: id[name],
    };
  };
  const invoice = async (
    contactId: string,
    due: number,
    lines: ReturnType<typeof line>[],
    issue?: number,
    paid?: [share: number, offset: number, method: string][],
    template?: string,
  ) => {
    const inv = await createInvoice(db, Chathuri, o, {
      contactId,
      dueDate: day(due),
      template,
      notes: "Goods once sold are not returnable. Bank: BOC Kandy, A/C 8800112233 (demo).",
      lines,
    });
    if (issue !== undefined) await issueInvoice(db, Chathuri, o, inv.id, { issueDate: day(issue) });
    const [row] = await admin<
      { total: bigint }[]
    >`select total_minor total from invoices where id = ${inv.id}`;
    const total = Number(row?.total ?? 0n);
    for (const [share, offset, method] of paid ?? [])
      await recordPayment(db, Chathuri, o, inv.id, {
        paymentDate: day(offset),
        amount: (Math.round(total * share) / 100).toFixed(2),
        method,
        reference:
          method === "cheque" ? `CHQ ${300100 + Math.abs(offset)}` : `SLIP-${Math.abs(offset)}`,
      });
    return inv.id;
  };
  await updateTaxSettings(db, owner, o, {
    vatRegistered: "on",
    tin: "117654321",
    address: "No. 92, Katugastota Road, Kandy",
    phone: "081 2234455",
    invoiceSeriesCode: "KDY",
  });
  await saveInvoiceTemplate(db, owner, o, null, {
    name: "Lakpura tax invoice",
    kind: "lk_vat",
    title: "Invoice",
    accentColor: "#9a3412",
    showLogo: "on",
    showAmountInWords: "on",
    defaultNotes: "Goods once sold are not returnable. Please pay within 30 days.",
    footer: "Lakpura Hardware (demo), Kandy. VAT registered.",
  });
  // paid
  await invoice(
    sirisena.id,
    -10,
    [line("Cement, 50 kg bag", 40), line("Wire nails, 1 kg", 10)],
    -18,
    [[1, -8, "bank_transfer"]],
    "lk_vat",
  );
  await invoice(hilltop.id, -2, [line("LED bulb, 9 W", 20), line("Light switch, single", 6)], -12, [
    [1, -3, "cheque"],
  ]);
  // partly paid
  await invoice(coop.id, 18, [line("Roofing sheet, 8 ft", 12), line("Wire nails, 1 kg", 4)], -6, [
    [0.4, -2, "cheque"],
  ]);
  // overdue
  await invoice(perera.id, -4, [line("Tile adhesive, 20 kg", 6), line("Wall putty, 5 kg", 4)], -34);
  await invoice(
    greenLeaf.id,
    -1,
    [
      line("Emulsion paint, white 4 L", 6),
      line("Paint roller set", 3),
      line("Paint brush, 3 inch", 6),
    ],
    -31,
    undefined,
    "lk_vat",
  );
  // issued, not yet due
  await invoice(
    sirisena.id,
    26,
    [line("Cement, 50 kg bag", 30), line("PVC pipe, 1/2 inch 3 m", 12)],
    -2,
    undefined,
    "lk_vat",
  );
  // drafts (no stock taken yet)
  await invoice(hilltop.id, 30, [line("Water tank, 1000 L", 1), line("PVC pipe, 1/2 inch 3 m", 4)]);
  await invoice(greenLeaf.id, 30, [
    line("Electric wire 1.5 mm, 100 m", 2),
    line("Light switch, single", 12),
  ]);

  // ---------- quotes ----------
  const quote = async (
    contactId: string,
    valid: number,
    lines: ReturnType<typeof line>[],
    sent?: number,
  ) => {
    const q = await createQuote(db, Chathuri, o, {
      contactId,
      validUntil: day(valid),
      notes:
        "Prices valid for 14 days. Delivery within Kandy included for orders over LKR 100,000.",
      lines,
    });
    if (sent !== undefined) await sendQuote(db, Chathuri, o, q.id, { issueDate: day(sent) });
    return q.id;
  };
  await quote(
    greenLeaf.id,
    14,
    [line("Cement, 50 kg bag", 200), line("Roofing sheet, 8 ft", 60)],
    -2,
  );
  const accepted = await quote(
    coop.id,
    10,
    [line("Emulsion paint, white 4 L", 12), line("Paint roller set", 6)],
    -5,
  );
  await decideQuote(db, Chathuri, o, accepted, "accepted");
  await quote(hilltop.id, 20, [line("Water tank, 1000 L", 2)]);

  // ---------- money in and out (three months) ----------
  const cats = async (kind: "income" | "expense") =>
    Object.fromEntries((await listCategories(db, owner, o, kind)).map((c) => [c.name, c.id]));
  const exp = await cats("expense");
  const inc = await cats("income");
  const cat = (m: Record<string, string>, ...names: string[]) =>
    names.map((x) => m[x]).find(Boolean) ?? Object.values(m)[0];
  for (const m of [0, 30, 60]) {
    for (const [description, amount, off, c] of [
      ["Shop rent", "120000.00", -m - 1, cat(exp, "Rent", "Office rent")],
      [
        "Electricity bill (CEB)",
        String(18500 + m * 41) + ".00",
        -m - 5,
        cat(exp, "Utilities", "Electricity"),
      ],
      ["Staff salaries", "385000.00", -m - 2, cat(exp, "Salaries", "Wages")],
      ["Lorry fuel", String(14200 + m * 23) + ".00", -m - 8, cat(exp, "Transport", "Travel")],
      ["Telephone and internet", "6490.00", -m - 11, cat(exp, "Utilities")],
    ] as const)
      await createEntry(db, Chathuri, o, "expense", {
        entryDate: day(off),
        amount,
        description,
        categoryId: c,
      });
    await createEntry(db, Chathuri, o, "income", {
      entryDate: day(-m - 14),
      amount: "18000.00",
      description: "Delivery charges collected",
      categoryId: cat(inc, "Other income", "Services"),
    });
  }
  await createEntry(db, Chathuri, o, "expense", {
    entryDate: day(-9),
    amount: "24500.00",
    description: "Lorry service and new tyre",
    categoryId: cat(exp, "Repairs", "Transport"),
  });

  // ---------- customers being chased (CRM) ----------
  const carePlan = await createDeal(db, Ruwan, o, {
    title: "Cement and steel for the Peradeniya site",
    contactId: sirisena.id,
    value: "1450000",
    source: "repeat",
    nextStep: "Confirm delivery dates",
    followUpDate: day(1),
    expectedCloseDate: day(10),
  });
  await moveDeal(db, Ruwan, o, carePlan.id, { stage: "negotiation" });
  const housing = await createDeal(db, owner, o, {
    title: "Paint for 24 houses",
    contactId: greenLeaf.id,
    value: "980000",
    source: "referral",
    nextStep: "Send colour cards",
    followUpDate: day(0),
  });
  await moveDeal(db, owner, o, housing.id, { stage: "proposal" });
  await createDeal(db, Ruwan, o, {
    title: "Hotel bathroom renovation materials",
    leadName: "Lake View Guest House",
    leadPhone: "081 223 7788",
    value: "320000",
    source: "walk_in",
    nextStep: "Visit the site",
    followUpDate: day(3),
  });
  await createFollowUp(db, owner, o, {
    title: "Call Green Leaf about the colour choice",
    kind: "call",
    dueDate: day(0),
    dealId: housing.id,
  });
  await createFollowUp(db, Ruwan, o, {
    title: "Chase Perera & Sons for the overdue invoice",
    kind: "call",
    dueDate: day(-1),
    contactId: perera.id,
    assigneeId: Chathuri.userId,
  });

  // ---------- people and HR ----------
  const closed = await holidays(k);
  await department(k, "sales", "Shop floor", Ruwan);
  await department(k, "logistics", "Stores", Mahesh);
  await department(k, "finance", "Accounts", Chathuri);
  await department(k, "crm", "Trade customers", Ruwan);
  await department(k, "people", "People & HR");
  await staff(k, [
    [owner, "Proprietor", null, null, -9 * 365],
    [Ruwan, "Shop Manager", "Shop floor", owner, -5 * 365],
    [Sanduni, "Cashier", "Shop floor", Ruwan, -2 * 365],
    [Nadeesha, "Cashier", "Shop floor", Ruwan, -20, "part_time"],
    [Mahesh, "Storekeeper", "Stores", Ruwan, -3 * 365],
    [Chathuri, "Accountant", "Accounts", owner, -4 * 365],
    [Pradeep, "Delivery driver", "Stores", Mahesh, -400],
  ]);
  const away = await askLeave(k, closed, Pradeep, "casual", 0, 1, {
    reason: "Child's school event",
  });
  await approve(k, Mahesh, away.id);
  const trip = await askLeave(k, closed, Mahesh, "annual", 9, 2, {
    reason: "Pilgrimage to Anuradhapura",
  });
  await approve(k, Ruwan, trip.id, "Pradeep will receive deliveries.");
  await askLeave(k, closed, Sanduni, "annual", 5, 1, { reason: "Family function" });
  await askLeave(k, closed, Chathuri, "casual", 3, 1, {
    halfDay: "am",
    reason: "Bank appointment",
  });
  // Nadeesha joined three weeks ago: part of her checklist is done
  await startOnboarding(db, owner, o, Nadeesha.userId);
  const [list] = (await getOnboarding(db, owner, o)).checklists;
  for (const step of list?.steps.slice(0, 3) ?? [])
    await setOnboardingStepDone(db, owner, o, step.id, true);
  await birthdays(k, [
    [Sanduni, 0],
    [Pradeep, 4],
  ]);

  // ---------- calendar and chat ----------
  const event = (by: Actor, input: Record<string, unknown>) =>
    createEvent(db, by, o, input).catch(() => undefined);
  await event(owner, {
    title: "Opening and cash float check",
    startDate: day(0),
    startTime: "08:00",
    endTime: "08:20",
    visibility: "everyone",
  });
  await event(Mahesh, {
    title: "Cement delivery from Lanka Cement",
    startDate: day(0),
    startTime: "10:30",
    endTime: "11:30",
    visibility: "everyone",
  });
  await event(Chathuri, {
    title: "Month-end stock count",
    startDate: day(6),
    startTime: "17:00",
    endTime: "19:00",
    visibility: "everyone",
    description: "Everyone stays back 2 hours. Count shelves A to F.",
  });
  await event(Ruwan, {
    title: "Site visit: Lake View Guest House",
    startDate: day(3),
    startTime: "14:00",
    endTime: "15:00",
  });
  const DAY = 24 * 60;
  await say(
    k,
    owner,
    "general",
    "Good morning all. Cement lorry comes at 10:30, keep the front clear please.",
    3 * DAY + 60,
  );
  await say(k, Mahesh, "general", "Noted. I'll move the roofing sheets to the back.", 3 * DAY + 50);
  await say(
    k,
    Sanduni,
    "general",
    "Card machine is slow again today, customers are waiting 👎",
    2 * DAY + 200,
  );
  await say(
    k,
    Ruwan,
    "general",
    "I called the bank, they're sending a new one on Friday.",
    2 * DAY + 180,
  );
  await say(
    k,
    Chathuri,
    "general",
    "Please put all supplier bills in the tray by 5pm. Month end soon.",
    DAY + 120,
  );
  await say(k, Mahesh, "general", "Water tanks: only 3 left. Should I order more?", 240);
  await say(
    k,
    Ruwan,
    `dm-${owner.userId}`,
    "Sirisena wants 10% off for the big cement order. OK?",
    95,
  );
  await say(
    k,
    Chathuri,
    `dm-${owner.userId}`,
    "Perera & Sons still haven't paid the October invoice.",
    40,
  );

  // ---------- the bank ----------
  await bankStatement(k, "Bank of Ceylon Kandy", [
    { d: -7, t: "CASH DEPOSIT KANDY BRANCH", in: 185000 },
    { d: -5, t: "SERVICE CHARGE", out: 50 },
    { d: -3, t: "CASH DEPOSIT KANDY BRANCH", in: 162500 },
  ]);

  await admin`update organizations set onboarding_auto = true where id = ${o}`;
  await dailyChecks(k);
  return o;
}
