/**
 * Fills a DEMO business with realistic sample data, so every page can be previewed:
 * people, clients, suppliers, projects, tasks (with every field), comments, income, expenses,
 * products and services, quotes, invoices and payments.
 *
 *   pnpm --filter @obd/application seed:demo you@example.com
 *
 * `you@example.com` must already have an account (sign up on the site first). You become the
 * Owner of a business called "Lanka Traders (demo)". Running it again REPLACES your old demo
 * business with a fresh one (only demo businesses are removed; see demo-cleanup.ts).
 * The demo teammates are placeholders: they cannot sign in.
 *
 * Uses DATABASE_URL_APP (the app's restricted role, so every rule and check applies) and
 * DATABASE_URL_ADMIN (only to look up your account and give the demo more seats), from
 * packages/db/.env. Never run it against a database with real customers.
 */
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { DEMO_NAME, removeDemoBusinesses } from "./demo-cleanup";
import { createDb } from "@obd/db";
import { config } from "dotenv";
import postgres from "postgres";
import { parseEstimate, SRI_LANKA_HOLIDAYS, weekStart } from "@obd/domain";
import {
  acceptInvitation,
  addProjectMember,
  addTaskComment,
  createContact,
  createEntry,
  createInvoice,
  createOrganization,
  convertQuoteToInvoice,
  createItem,
  listItems,
  receiveStock,
  recordSale,
  setStockSettings,
  createProject,
  createQuote,
  createTask,
  decideQuote,
  decideLeave,
  updateDepartment,
  createFollowUp,
  getOnboarding,
  importSriLankaHolidays,
  listStaff,
  setOnboardingStepDone,
  startOnboarding,
  updateStaffPrivate,
  updateStaffWork,
  requestLeave,
  inviteMember,
  issueInvoice,
  listCategories,
  recordPayment,
  createDeal,
  moveDeal,
  uploadStatement,
  getStatement,
  importStatement,
  openChat,
  postChatMessage,
  createEvent,
  logTime,
  setProjectRates,
  billProjectTime,
  saveInvoiceTemplate,
  updateTaxSettings,
  updateTimeBilling,
  sendQuote,
  setProjectArchived,
  updateProject,
  type Actor,
} from "../src/index";

// fileURLToPath (not .pathname) so the path also works on Windows ("E:\\...")
config({ path: fileURLToPath(new URL("../../db/.env", import.meta.url)), quiet: true });

const email = process.argv[2]?.trim().toLowerCase() ?? "";
if (!email.includes("@")) {
  console.error("Usage: pnpm --filter @obd/application seed:demo you@example.com");
  process.exit(1);
}
const APP = process.env.DATABASE_URL_APP;
const ADMIN = process.env.DATABASE_URL_ADMIN;
if (!APP || !ADMIN) {
  console.error("DATABASE_URL_APP and DATABASE_URL_ADMIN must be set in packages/db/.env");
  process.exit(1);
}

/** Dates relative to today, so the demo always looks current. */
const day = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

async function findAccount(sql: postgres.Sql): Promise<Actor> {
  // Supabase keeps accounts in auth.users; a plain Postgres (tests, local) only has our users table.
  const [check] = await sql<
    { hasAuth: boolean }[]
  >`select exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') as "hasAuth"`;
  const rows = check?.hasAuth
    ? await sql<{ id: string; email: string; name: string | null }[]>`
        select id::text, email, raw_user_meta_data->>'full_name' as name
        from auth.users where lower(email) = ${email} limit 1`
    : await sql<{ id: string; email: string; name: string | null }[]>`
        select id::text, email, full_name as name from users where lower(email) = ${email} limit 1`;
  const row = rows[0];
  if (!row) {
    console.error(`No account for ${email}. Sign up on the site first, then run this again.`);
    process.exit(1);
  }
  return { userId: row.id, email: row.email, name: row.name };
}

async function main() {
  const admin = postgres(ADMIN!, { prepare: false, max: 1 });
  const { db, close } = createDb(APP!, { max: 4 });
  try {
    const owner = await findAccount(admin);
    const removed = await removeDemoBusinesses(admin, owner.userId);
    if (removed) console.log(`Removed ${removed} old demo business${removed === 1 ? "" : "es"}.`);
    console.log(`Creating a demo business for ${owner.email}…`);

    const org = await createOrganization(db, owner, {
      name: DEMO_NAME,
      primaryColor: "#1e3a5f",
      secondaryColor: "#111827",
    });
    // the demo needs more than the Starter plan's 3 seats; checklists are started by hand below
    // (not one for every teammate who joins), then the usual setting is put back at the end
    await admin`update organizations set plan_key = 'growth', seat_limit = 15, onboarding_auto = false where id = ${org.id}`;
    const o = org.id;
    // this demo business charges clients by the hour (rates, billable time)
    await updateTimeBilling(db, owner, o, { timeBilling: "hourly" });

    // ---------- people ----------
    const people = [
      ["Nimali Perera", "admin"],
      ["Kasun Silva", "project_manager"],
      ["Dilini Fernando", "member"],
      ["Tharindu Jayasuriya", "member"],
      ["Ayesha Rahman", "finance_manager"],
      // a second Member with no work assigned yet: to check the app from a member's side
      ["Ishanka Jayakody", "member"],
    ] as const;
    type Name = "Nimali" | "Kasun" | "Dilini" | "Tharindu" | "Ayesha" | "Ishanka";
    const team = {} as Record<Name, Actor>;
    for (const [name, roleKey] of people) {
      const slug = name.toLowerCase().replace(/\s+/g, ".");
      const person: Actor = {
        userId: randomUUID(),
        email: `${slug}.${o.slice(0, 6)}@demo.onbusinessdesk.local`,
        name,
      };
      const { token } = await inviteMember(db, owner, o, { email: person.email, roleKey });
      await acceptInvitation(db, person, token);
      team[name.split(" ")[0] as Name] = person;
    }
    const { Nimali, Kasun, Dilini, Tharindu, Ayesha } = team;

    // ---------- clients and suppliers ----------
    const contact = (
      kind: "client" | "supplier",
      name: string,
      mail: string,
      phone: string,
      notes?: string,
    ) => createContact(db, owner, o, { kind, name, email: mail, phone, notes });
    const clientList: [string, string, string, string?][] = [
      [
        "Island Foods (Pvt) Ltd",
        "accounts@islandfoods.lk",
        "+94 11 234 5678",
        "Pays within 30 days.",
      ],
      ["Ceylon Tea Exports", "finance@ceylontea.lk", "+94 81 222 3344"],
      [
        "Green Mart Supermarkets",
        "ap@greenmart.lk",
        "+94 11 555 0101",
        "Prefers invoices in PDF by email.",
      ],
      ["Harbour Logistics", "billing@harbourlog.lk", "+94 91 223 4455"],
      ["Kandy Crafts", "hello@kandycrafts.lk", "+94 81 777 8899"],
      [
        "Sunrise Hotels Group",
        "procurement@sunrisehotels.lk",
        "+94 11 288 9900",
        "Three hotels: Galle, Kandy, Ella.",
      ],
      ["Lotus Pharmacy Chain", "it@lotuspharmacy.lk", "+94 11 470 1212"],
      ["Ruhuna Fisheries Co-op", "office@ruhunafish.lk", "+94 41 222 7788", "Call before 11am."],
      ["Pearl Bay Resorts", "gm@pearlbay.lk", "+94 91 438 0000"],
      ["Colombo Dental Care", "admin@cmbdental.lk", "+94 11 259 3030"],
    ];
    const supplierList: [string, string, string, string?][] = [
      ["Colombo Print House", "orders@cmbprint.lk", "+94 11 432 1000"],
      [
        "LankaCloud Hosting",
        "billing@lankacloud.lk",
        "+94 11 600 6000",
        "Monthly invoice on the 1st.",
      ],
      ["Metro Office Supplies", "sales@metrooffice.lk", "+94 11 268 4040"],
      ["Speedy Couriers", "accounts@speedy.lk", "+94 77 300 3000"],
      ["Bright Ads Media", "billing@brightads.lk", "+94 11 455 9090"],
    ];
    const clients = [];
    for (const [n, m, ph, no] of clientList) clients.push(await contact("client", n, m, ph, no));
    const suppliers = [];
    for (const [n, m, ph, no] of supplierList)
      suppliers.push(await contact("supplier", n, m, ph, no));
    type C = (typeof clients)[0];
    const [
      islandFoods,
      ceylonTea,
      greenMart,
      harbour,
      kandyCrafts,
      sunrise,
      lotus,
      ruhuna,
      pearl,
      dental,
    ] = clients as [C, C, C, C, C, C, C, C, C, C];
    const [printHouse, cloudHost, officeSupplies, couriers, brightAds] = suppliers as [
      (typeof suppliers)[0],
      (typeof suppliers)[0],
      (typeof suppliers)[0],
      (typeof suppliers)[0],
      (typeof suppliers)[0],
    ];

    // ---------- projects ----------
    const project = async (
      name: string,
      clientId: string,
      startDate: string,
      dueDate: string,
      description: string,
      members: Actor[],
      status?: "on_hold" | "completed" | "archived",
    ) => {
      const p = await createProject(db, owner, o, {
        name,
        clientId,
        startDate,
        dueDate,
        description,
      });
      for (const m of members) await addProjectMember(db, owner, o, p.id, m.userId);
      if (status === "archived") await setProjectArchived(db, owner, o, p.id, true);
      else if (status)
        await updateProject(db, owner, o, p.id, {
          name,
          clientId,
          startDate,
          dueDate,
          description,
          status,
        });
      return p.id;
    };
    const website = await project(
      "Website revamp",
      islandFoods.id,
      day(-40),
      day(12),
      "New website for Island Foods: product catalogue, store finder and an online order form.",
      [Nimali, Kasun, Dilini, Tharindu],
    );
    const app = await project(
      "Mobile ordering app",
      greenMart.id,
      day(-20),
      day(45),
      "Android and iOS app so Green Mart customers can order for home delivery.",
      [Kasun, Dilini, Tharindu],
    );
    const brand = await project(
      "Brand refresh",
      ceylonTea.id,
      day(-60),
      day(-5),
      "New logo, packaging labels and a brand guide for export markets.",
      [Nimali, Dilini],
    );
    const booking = await project(
      "Hotel booking system",
      sunrise.id,
      day(-15),
      day(60),
      "Room booking and payments for three Sunrise hotels, with a front-desk view.",
      [Kasun, Tharindu, Dilini],
    );
    const pos = await project(
      "Pharmacy stock and POS",
      lotus.id,
      day(-30),
      day(30),
      "Point of sale and stock control for 12 Lotus Pharmacy branches.",
      [Kasun, Tharindu],
    );
    const ruhunaSite = await project(
      "Co-op catch tracker",
      ruhuna.id,
      day(-10),
      day(40),
      "Simple app for recording daily catches and payments to members.",
      [Dilini],
      "on_hold",
    );
    const tracking = await project(
      "Shipment tracking portal",
      harbour.id,
      day(-90),
      day(-20),
      "A portal where Harbour Logistics customers track their containers.",
      [Kasun, Tharindu],
      "completed",
    );
    await project(
      "Online shop setup",
      kandyCrafts.id,
      day(-120),
      day(-70),
      "Online shop with card payments and island-wide delivery.",
      [Dilini, Tharindu],
      "completed",
    );
    await project(
      "2025 catalogue print",
      islandFoods.id,
      day(-200),
      day(-150),
      "Printed product catalogue for 2025.",
      [Nimali],
      "archived",
    );

    // ---------- tasks ----------
    type T = {
      p: string;
      title: string;
      status?: string;
      priority?: string;
      tag?: "dev" | "qa";
      progress?: number;
      estimate?: string;
      due?: number;
      reporter?: Actor;
      who?: Actor[];
      description?: string;
      comments?: [Actor, string][];
    };
    const tasks: T[] = [
      {
        p: website,
        title: "Design the home page",
        status: "done",
        priority: "high",
        tag: "dev",
        progress: 100,
        estimate: "6h",
        due: -10,
        reporter: Nimali,
        who: [Dilini],
        description:
          "Hero with seasonal products, featured categories and a store finder strip.\n\nUse the new brand colours. Mobile first.",
        comments: [
          [Nimali, "Looks great. Please make the store finder button larger."],
          [Dilini, "Done, and pushed to staging."],
        ],
      },
      {
        p: website,
        title: "Build the product catalogue pages",
        status: "in_progress",
        priority: "high",
        tag: "dev",
        progress: 60,
        estimate: "16h",
        due: 3,
        reporter: Kasun,
        who: [Dilini, Tharindu],
        description:
          "Category list, product detail and search.\n\nAcceptance:\n- filters by category and price\n- product page shows pack sizes\n- works on 360px wide screens",
        comments: [[Kasun, "Client sent 40 more product photos, they are in the project files."]],
      },
      {
        p: website,
        title: "Store finder with Google Maps",
        priority: "medium",
        tag: "dev",
        estimate: "8h",
        due: 7,
        reporter: Kasun,
        who: [Tharindu],
      },
      {
        p: website,
        title: "Test the order form on phones",
        priority: "high",
        tag: "qa",
        estimate: "4h",
        due: 9,
        reporter: Kasun,
        who: [Nimali],
      },
      {
        p: website,
        title: "Write product descriptions (Sinhala and Tamil)",
        status: "in_review",
        progress: 90,
        estimate: "10h",
        due: 1,
        reporter: Nimali,
        who: [Dilini],
      },
      {
        p: website,
        title: "Set up hosting and SSL",
        priority: "low",
        tag: "dev",
        estimate: "2h",
        due: 11,
        reporter: Kasun,
      },
      {
        p: website,
        title: "Approve the home page design",
        priority: "high",
        estimate: "30m",
        due: 0,
        reporter: Nimali,
        who: [owner],
      },
      {
        p: website,
        title: "Send the client the staging link",
        estimate: "15m",
        due: 2,
        reporter: Kasun,
        who: [owner],
      },
      {
        p: app,
        title: "Agree screens with Green Mart",
        status: "done",
        priority: "urgent",
        progress: 100,
        estimate: "3h",
        due: -8,
        reporter: Kasun,
        who: [Kasun],
      },
      {
        p: app,
        title: "Sign-in with phone number (OTP)",
        status: "in_progress",
        priority: "high",
        tag: "dev",
        progress: 35,
        estimate: "12h",
        due: 6,
        reporter: Kasun,
        who: [Tharindu],
        comments: [[Tharindu, "Waiting for the SMS gateway account from the client."]],
      },
      {
        p: app,
        title: "Cart and checkout",
        priority: "high",
        tag: "dev",
        estimate: "20h",
        due: 18,
        reporter: Kasun,
        who: [Dilini, Tharindu],
      },
      {
        p: app,
        title: "Test checkout with card payments",
        tag: "qa",
        estimate: "6h",
        due: 25,
        reporter: Kasun,
      },
      {
        p: app,
        title: "Push notifications for order status",
        priority: "low",
        tag: "dev",
        estimate: "8h",
        due: 30,
        reporter: Kasun,
        who: [Tharindu],
      },
      {
        p: app,
        title: "App store listing and screenshots",
        priority: "low",
        estimate: "4h",
        due: 40,
        reporter: Kasun,
        who: [Dilini],
      },
      {
        p: brand,
        title: "Final logo files",
        status: "in_review",
        priority: "urgent",
        progress: 95,
        estimate: "5h",
        due: -3,
        reporter: Nimali,
        who: [Dilini],
        comments: [[Nimali, "Client wants a version for dark backgrounds too."]],
      },
      {
        p: brand,
        title: "Brand guide PDF",
        status: "in_progress",
        priority: "high",
        progress: 50,
        estimate: "8h",
        due: -1,
        reporter: Nimali,
        who: [Dilini],
      },
      {
        p: brand,
        title: "Packaging label templates",
        status: "done",
        progress: 100,
        estimate: "6h",
        due: -12,
        reporter: Nimali,
        who: [Dilini],
      },
      {
        p: booking,
        title: "Room types and rates setup",
        status: "in_progress",
        priority: "high",
        tag: "dev",
        progress: 40,
        estimate: "10h",
        due: 5,
        reporter: Kasun,
        who: [Tharindu],
      },
      {
        p: booking,
        title: "Online payment with PayHere",
        priority: "urgent",
        tag: "dev",
        estimate: "14h",
        due: 14,
        reporter: Kasun,
        who: [Tharindu, Dilini],
        description:
          "Card and mobile wallet payments. Refunds from the front desk.\n\nNeeds the merchant ID from Sunrise finance.",
      },
      {
        p: booking,
        title: "Front-desk check-in screen",
        tag: "dev",
        estimate: "12h",
        due: 21,
        reporter: Kasun,
        who: [Dilini],
      },
      {
        p: booking,
        title: "Test double bookings",
        priority: "high",
        tag: "qa",
        estimate: "5h",
        due: 24,
        reporter: Kasun,
        who: [Kasun],
      },
      {
        p: booking,
        title: "Train hotel staff",
        priority: "low",
        estimate: "6h",
        due: 55,
        reporter: Nimali,
      },
      {
        p: pos,
        title: "Barcode scanning at the till",
        status: "done",
        priority: "high",
        tag: "dev",
        progress: 100,
        estimate: "8h",
        due: -6,
        reporter: Kasun,
        who: [Tharindu],
      },
      {
        p: pos,
        title: "Stock transfers between branches",
        status: "in_progress",
        tag: "dev",
        progress: 25,
        estimate: "16h",
        due: 10,
        reporter: Kasun,
        who: [Tharindu],
        comments: [
          [Kasun, "Lotus asked for a print-out for each transfer."],
          [Tharindu, "Added to the scope, will show a PDF slip."],
        ],
      },
      {
        p: pos,
        title: "Expiry date alerts",
        priority: "high",
        tag: "dev",
        estimate: "6h",
        due: 15,
        reporter: Kasun,
      },
      {
        p: pos,
        title: "Test end-of-day cash report",
        status: "in_review",
        tag: "qa",
        progress: 80,
        estimate: "3h",
        due: 4,
        reporter: Kasun,
        who: [Kasun],
      },
      {
        p: ruhunaSite,
        title: "Interview co-op members",
        status: "done",
        progress: 100,
        estimate: "4h",
        due: -5,
        reporter: Nimali,
        who: [Dilini],
      },
      {
        p: ruhunaSite,
        title: "Paper form to app screens",
        priority: "low",
        estimate: "6h",
        due: 20,
        reporter: Nimali,
        who: [Dilini],
      },
      {
        p: tracking,
        title: "Container status API",
        status: "done",
        priority: "high",
        tag: "dev",
        progress: 100,
        estimate: "24h",
        due: -30,
        reporter: Kasun,
        who: [Tharindu],
      },
      {
        p: tracking,
        title: "End-to-end testing",
        status: "done",
        tag: "qa",
        progress: 100,
        estimate: "8h",
        due: -22,
        reporter: Kasun,
        who: [Kasun],
      },
    ];
    await addProjectMember(db, owner, o, website, owner.userId).catch(() => undefined);
    const createdTasks: { id: string; t: T }[] = [];
    for (const t of tasks) {
      const created = await createTask(db, owner, o, t.p, {
        title: t.title,
        description: t.description ?? null,
        status: t.status ?? "todo",
        priority: t.priority ?? "medium",
        tag: t.tag ?? null,
        progress: t.progress ?? 0,
        estimate: t.estimate ?? null,
        dueDate: t.due === undefined ? null : day(t.due),
        reporterId: t.reporter?.userId ?? null,
        assigneeIds: (t.who ?? []).map((w) => w.userId),
      });
      for (const [author, body] of t.comments ?? []) {
        await addTaskComment(db, author, o, created.id, body);
      }
      createdTasks.push({ id: created.id, t });
    }

    // ---------- time: what people logged on their tasks over the last three weeks ----------
    const notes = [
      "Worked through the review comments",
      "Client call and follow-up",
      "Build and test",
      "Fixes after testing",
      "",
      "Planning and notes",
    ];
    let k = 0;
    for (const { id, t } of createdTasks) {
      if (!t.who?.length || (t.status ?? "todo") === "todo") continue;
      const estimate = t.estimate ? (parseEstimate(t.estimate) ?? 240) : 240;
      const share = t.status === "done" ? 0.8 + (k % 5) * 0.1 : 0.3 + (k % 4) * 0.1;
      for (const who of t.who) {
        let left = Math.max(30, Math.round((estimate * share) / t.who.length / 15) * 15);
        while (left > 0) {
          const minutes = Math.min(left, [90, 120, 45, 180, 60][k % 5]!);
          left -= minutes;
          k++;
          await logTime(db, who, o, {
            taskId: id,
            date: day(-((k * 3) % 20)),
            duration: minutes,
            note: notes[k % notes.length],
            billable: k % 7 === 0 ? "" : "on",
          }).catch(() => undefined); // archived projects can't take time
        }
      }
    }
    // hourly rates, and last month's website time billed as a draft invoice
    await setProjectRates(db, owner, o, website, {
      rate: "4500",
      people: { [Kasun.userId]: "6000" },
    });
    await setProjectRates(db, owner, o, app, { rate: "5000" });
    await setProjectRates(db, owner, o, booking, { rate: "4000" });
    await billProjectTime(db, Ayesha, o, website, { dueDate: day(25), taxRate: "" }).catch(
      () => undefined,
    );

    // ---------- income and expenses (three months) ----------
    const cats = async (kind: "income" | "expense") =>
      Object.fromEntries((await listCategories(db, owner, o, kind)).map((c) => [c.name, c.id]));
    const inc = await cats("income");
    const exp = await cats("expense");
    const pick = (m: Record<string, string>, i: number) =>
      Object.values(m)[i % Object.keys(m).length];
    type E = [
      kind: "income" | "expense",
      description: string,
      amount: string,
      offset: number,
      contactId?: string | undefined,
      projectId?: string,
    ];
    const entries: E[] = [];
    for (const month of [0, 30, 60]) {
      entries.push(
        ["expense", "Cloud hosting (monthly)", "12900.00", -month - 3, cloudHost.id],
        ["expense", "Office rent", "85000.00", -month - 1],
        ["expense", "Office internet", "8990.00", -month - 4],
        ["expense", "Electricity bill", String(14000 + month * 37) + ".00", -month - 6],
        ["expense", "Courier charges", String(3200 + month * 11) + ".00", -month - 9, couriers.id],
        ["expense", "Stationery and printer ink", "6450.00", -month - 12, officeSupplies.id],
        ["income", "Website maintenance retainer", "45000.00", -month - 15, islandFoods.id],
        ["income", "Hosting resale", "18000.00", -month - 2, kandyCrafts.id],
      );
    }
    entries.push(
      ["expense", "Printing: brand guide proofs", "18500.00", -12, printHouse.id, brand],
      ["expense", "Taxi to client meeting", "2350.00", -2, undefined, website],
      ["expense", "Stock photos", "6400.00", -20, undefined, website],
      ["expense", "Facebook ads for Kandy Crafts launch", "25000.00", -75, brightAds.id],
      ["expense", "Test phones for the app", "64000.00", -18, undefined, app],
      ["expense", "Team lunch after launch", "11800.00", -21],
      ["income", "Consulting session", "35000.00", -9, ceylonTea.id],
      ["income", "Logo design for Pearl Bay", "40000.00", -27],
      ["income", "Workshop: digital marketing basics", "22500.00", -44],
    );
    for (const [
      i,
      [kind, description, amount, offset, contactId, projectId],
    ] of entries.entries()) {
      await createEntry(db, owner, o, kind, {
        entryDate: day(offset),
        amount,
        description,
        categoryId: pick(kind === "income" ? inc : exp, i),
        contactId,
        projectId,
        reference: kind === "expense" && i % 3 === 0 ? `R-${1000 + i}` : undefined,
      });
    }

    // ---------- invoices and payments ----------
    const invoice = async (
      contactId: string,
      projectId: string | undefined,
      due: number,
      lines: [string, string, string][],
      issue?: number,
      paid?: [string, number][],
    ) => {
      const inv = await createInvoice(db, Ayesha, o, {
        contactId,
        projectId,
        dueDate: day(due),
        notes: "Thank you for your business. Bank: Commercial Bank, A/C 1234567890 (demo).",
        lines: lines.map(([description, quantity, unitPrice]) => ({
          description,
          quantity,
          unitPrice,
          taxRate: "",
        })),
      });
      if (issue !== undefined) await issueInvoice(db, Ayesha, o, inv.id, { issueDate: day(issue) });
      for (const [amount, offset] of paid ?? []) {
        await recordPayment(db, Ayesha, o, inv.id, {
          paymentDate: day(offset),
          amount,
          method: "bank_transfer",
          reference: `SLIP-${Math.abs(offset)}`,
        });
      }
    };
    // paid in full
    await invoice(
      islandFoods.id,
      website,
      14,
      [
        ["Website revamp: design phase", "1", "150000"],
        ["Stock photo licences", "1", "6400"],
      ],
      -16,
      [["156400", -3]],
    );
    await invoice(harbour.id, tracking, -40, [["Tracking portal: phase 2", "1", "220000"]], -70, [
      ["220000", -45],
    ]);
    await invoice(
      kandyCrafts.id,
      undefined,
      -60,
      [
        ["Online shop setup", "1", "175000"],
        ["Product photography", "30", "1500"],
      ],
      -90,
      [
        ["100000", -80],
        ["120000", -62],
      ],
    );
    // partly paid
    await invoice(
      islandFoods.id,
      website,
      20,
      [["Website revamp: build phase (part 1)", "1", "180000"]],
      -10,
      [["90000", -1]],
    );
    await invoice(lotus.id, pos, 10, [["POS: first 6 branches", "6", "35000"]], -20, [
      ["105000", -8],
    ]);
    // issued and overdue
    await invoice(
      ceylonTea.id,
      brand,
      -5,
      [
        ["Brand refresh: logo and labels", "1", "120000"],
        ["Brand guide", "1", "65000"],
      ],
      -35,
    );
    await invoice(
      sunrise.id,
      booking,
      -2,
      [["Booking system: discovery and design", "1", "95000"]],
      -32,
    );
    // issued, not yet due
    await invoice(greenMart.id, app, 30, [["Mobile app: discovery workshop", "2", "45000"]], 0);
    await invoice(lotus.id, pos, 25, [["Hosting and support (3 months)", "3", "15000"]], -5);
    // drafts
    await invoice(harbour.id, tracking, 15, [["Tracking portal: final handover", "1", "95000"]]);
    await invoice(sunrise.id, booking, 30, [
      ["Booking system: build phase", "1", "240000"],
      ["PayHere setup", "1", "15000"],
    ]);

    // ---------- products and services ----------
    for (const [name, unitPrice, unit, taxRate, kind] of [
      ["Website design", "150000", "", "18", "service"],
      ["Mobile app screen design", "12000", "screen", "18", "service"],
      ["Developer time", "4500", "hour", "18", "service"],
      ["Hosting and support", "15000", "month", "18", "service"],
      ["Logo and brand guide", "65000", "", "18", "service"],
      ["Printed brochures (A4, 100)", "18500", "pack", "", "product"],
      // shop products, for the sales counter
      ["Ceylon tea, 400 g", "1450", "pack", "", "product"],
      ["Coconut oil, 1 L", "980", "bottle", "", "product"],
      ["Kithul treacle, 750 ml", "1650", "bottle", "", "product"],
      ["Gift hamper", "6500", "box", "18", "product"],
    ] as const) {
      await createItem(db, owner, o, { name, unitPrice, unit, taxRate, kind });
    }

    // ---------- stock for the shop products, then a few counter sales ----------
    const shopItems = (await listItems(db, owner, o)).items.filter((i) => i.kind === "product");
    const byName = (n: string) => shopItems.find((i) => i.name.startsWith(n))!.id;
    for (const [item, quantity, cost, lowStockAt] of [
      ["Ceylon tea", "40", "38000", "10"],
      ["Coconut oil", "24", "16800", "6"],
      ["Kithul", "8", "9600", "4"],
      ["Gift hamper", "3", "", "2"],
    ] as const) {
      await receiveStock(
        db,
        owner,
        o,
        { itemId: byName(item), quantity, supplierId: officeSupplies.id, cost, movedOn: day(-7) },
        day(-7),
      );
      await setStockSettings(db, owner, o, { itemId: byName(item), trackStock: "on", lowStockAt });
    }
    for (const [who, item, quantity, when] of [
      [owner, "Ceylon tea", "4", day(-1)],
      [owner, "Coconut oil", "2", day(-1)],
      [owner, "Ceylon tea", "3", day(0)],
      [owner, "Kithul", "1", day(0)],
      [owner, "Gift hamper", "1", day(0)],
    ] as const) {
      await recordSale(db, who, o, { itemId: byName(item), quantity }, when);
    }

    // ---------- quotes ----------
    const quote = async (
      contactId: string,
      projectId: string | undefined,
      validFor: number,
      lines: [string, string, string, string?][],
      sent?: number,
    ) => {
      const q = await createQuote(db, Ayesha, o, {
        contactId,
        projectId,
        validUntil: day(validFor),
        notes: "Prices valid for 30 days. 50% advance, balance on delivery.",
        lines: lines.map(([description, quantity, unitPrice, taxRate]) => ({
          description,
          quantity,
          unitPrice,
          taxRate: taxRate ?? "18",
        })),
      });
      if (sent !== undefined) await sendQuote(db, Ayesha, o, q.id, { issueDate: day(sent) });
      return q.id;
    };
    await quote(pearl.id, undefined, 30, [
      ["Website design", "1", "150000"],
      ["Hosting and support (per month)", "12", "15000"],
    ]);
    await quote(
      dental.id,
      undefined,
      20,
      [
        ["Online booking page", "1", "85000"],
        ["Developer time (per hour)", "10", "4500"],
      ],
      -3,
    );
    const accepted = await quote(
      sunrise.id,
      booking,
      25,
      [
        ["Booking system: build phase", "1", "240000"],
        ["PayHere setup", "1", "15000"],
      ],
      -12,
    );
    await decideQuote(db, Ayesha, o, accepted, "accepted");
    const invoiced = await quote(
      lotus.id,
      pos,
      20,
      [["POS: remaining 6 branches", "6", "35000"]],
      -15,
    );
    await convertQuoteToInvoice(db, Ayesha, o, invoiced, { dueDate: day(20) });
    const declined = await quote(
      kandyCrafts.id,
      undefined,
      10,
      [["Printed brochures (A4, 100)", "5", "18500", ""]],
      -25,
    );
    await decideQuote(db, Ayesha, o, declined, "declined");
    await quote(greenMart.id, app, -2, [["Loyalty points feature", "1", "120000"]], -40); // expired

    // ---------- Sri Lanka VAT: tax details, a saved template and tax invoices ----------
    await updateTaxSettings(db, owner, o, {
      vatRegistered: "on",
      tin: "114567890",
      address: "No. 45, Galle Road, Colombo 03",
      phone: "011 2345678",
      invoiceSeriesCode: "MAIN",
    });
    await saveInvoiceTemplate(db, owner, o, null, {
      name: "Lanka Traders tax invoice",
      kind: "lk_vat",
      title: "Invoice",
      accentColor: "#0f766e",
      showLogo: "on",
      showAmountInWords: "on",
      defaultNotes: "Please pay within 30 days. Bank: Commercial Bank, A/C 1234567890 (demo).",
      footer: "Thank you for your business. Lanka Traders (demo), VAT reg.",
    });
    await saveInvoiceTemplate(db, owner, o, null, {
      name: "Simple receipt-style",
      kind: "standard",
      title: "Bill",
      accentColor: "#7c3aed",
      showLogo: "",
      showAmountInWords: "on",
      defaultNotes: "",
      footer: "Goods once sold are not returnable.",
    });
    const vatClient = await createContact(db, owner, o, {
      kind: "client",
      name: "Ceylon Tea Exports (Pvt) Ltd",
      email: `accounts.${o.slice(0, 6)}@demo.onbusinessdesk.local`,
      phone: "011 2987654",
      address: "No. 12, Union Place, Colombo 02",
      tin: "102345678",
      notes: "VAT registered. Needs tax invoices.",
    });
    const taxInvoice = async (due: number, lines: [string, string, string][], issue?: number) => {
      const inv = await createInvoice(db, Ayesha, o, {
        contactId: vatClient.id,
        dueDate: day(due),
        supplyDate: issue !== undefined ? day(issue - 3) : undefined,
        template: "lk_vat",
        notes: "Please pay within 30 days.",
        lines: lines.map(([description, quantity, unitPrice]) => ({
          description,
          quantity,
          unitPrice,
          taxRate: "18",
        })),
      });
      if (issue !== undefined) await issueInvoice(db, Ayesha, o, inv.id, { issueDate: day(issue) });
    };
    await taxInvoice(20, [["Export documentation system: phase 1", "1", "180000"]], -10);
    await taxInvoice(
      25,
      [
        ["Monthly support (December)", "1", "45000"],
        ["Extra training session", "2", "12500"],
      ],
      -2,
    );
    await taxInvoice(30, [["Warehouse barcode labels setup", "1", "60000"]]); // draft

    // ---------- calendar: meetings, visits and a day off ----------
    const meet = (by: Actor, input: Record<string, unknown>) =>
      createEvent(db, by, o, input).catch(() => undefined);
    for (const w of [-14, -7, 0, 7, 14]) {
      const monday = weekStart(day(w));
      await meet(Kasun, {
        title: "Weekly team stand-up",
        startDate: monday,
        startTime: "09:30",
        endTime: "10:00",
        location: "https://meet.google.com/abc-defg-hij",
        attendeeIds: [Kasun, Dilini, Tharindu, Nimali].map((p) => p.userId),
      });
    }
    // today: something for the home page's timeline, open to the whole team
    await meet(owner, {
      title: "Morning planning",
      startDate: day(0),
      startTime: "08:30",
      endTime: "09:15",
      visibility: "everyone",
    });
    await meet(Ayesha, {
      title: "Call with the bank about the POS machines",
      startDate: day(0),
      startTime: "11:00",
      endTime: "12:00",
      visibility: "everyone",
    });
    await meet(Kasun, {
      title: "Island Foods: staging walkthrough",
      startDate: day(0),
      startTime: "15:00",
      endTime: "16:30",
      location: "Island Foods office, Colombo 3",
      attendeeIds: [owner, Kasun, Dilini].map((p) => p.userId),
    });
    await meet(owner, {
      title: "Website review with Island Foods",
      startDate: day(2),
      startTime: "14:00",
      endTime: "15:00",
      location: "Island Foods office, Colombo 3",
      projectId: website,
      contactId: islandFoods.id,
      attendeeIds: [owner.userId, Kasun.userId, Dilini.userId],
      description: "Walk through the new home page and the product catalogue.",
    });
    await meet(Kasun, {
      title: "POS rollout: branch visit",
      startDate: day(5),
      startTime: "10:00",
      endTime: "13:00",
      location: "Lotus Pharmacy, Kandy branch",
      projectId: pos,
      attendeeIds: [Kasun.userId, Tharindu.userId],
    });
    await meet(Ayesha, {
      title: "Month-end closing",
      startDate: day(9),
      startTime: "15:00",
      endTime: "16:30",
      attendeeIds: [Ayesha.userId, owner.userId],
      visibility: "invited",
    });
    await meet(owner, {
      title: "Office closed (holiday)",
      allDay: "on",
      startDate: day(12),
      description: "No work planned. Urgent support only.",
    });
    await meet(Nimali, {
      title: "New laptop setup for Dilini",
      startDate: day(-3),
      startTime: "11:00",
      endTime: "12:00",
      attendeeIds: [Nimali.userId, Dilini.userId],
    });

    // ---------- chat: a few days of conversation ----------
    // everyone "joined" a month ago, so the older demo messages count as unread where they should
    await admin`update memberships set created_at = now() - interval '30 days' where org_id = ${o}`;
    const say = async (by: Actor, key: string, body: string, minutesAgo: number) => {
      const room = await openChat(db, by, o, key);
      const { id } = await postChatMessage(db, by, o, room.id, body);
      const at = new Date(Date.now() - minutesAgo * 60000);
      await admin`update chat_messages set created_at = ${at} where id = ${id}`;
      await admin`update chat_conversations set last_message_at = (select max(created_at) from chat_messages where conversation_id = ${room.id}) where id = ${room.id}`;
    };
    const DAY = 24 * 60;
    await say(
      owner,
      "general",
      "Good morning everyone! Welcome to our new workspace 🎉",
      3 * DAY + 120,
    );
    await say(
      Kasun,
      "general",
      "Thanks! Much easier than WhatsApp groups for work.",
      3 * DAY + 110,
    );
    await say(
      Ayesha,
      "general",
      "Reminder: please send your expense receipts by Friday.",
      2 * DAY + 300,
    );
    await say(Dilini, "general", "Will do 👍", 2 * DAY + 290);
    await say(
      Nimali,
      "general",
      "The office Wi-Fi password changed today. Ask me if you need it.",
      DAY + 200,
    );
    await say(Kasun, "general", "Stand-up moved to 10:00 tomorrow, see the calendar.", 180);
    await say(
      Kasun,
      `p-${website}`,
      "Home page design is up for review: https://example.com/staging",
      2 * DAY + 60,
    );
    await say(
      Dilini,
      `p-${website}`,
      "Looks great. I'll start the product pages today.",
      2 * DAY + 30,
    );
    await say(
      Kasun,
      `p-${website}`,
      "Island Foods want the store finder before the catalogue.",
      300,
    );
    await say(Dilini, `p-${website}`, "OK, switching. Should be ready by Wednesday.", 240);
    await say(
      Tharindu,
      `p-${pos}`,
      "Kandy branch printer is offline, I'll check it on the visit.",
      DAY + 30,
    );
    await say(
      Kasun,
      `dm-${owner.userId}`,
      "Can we talk about the hotel project budget this week?",
      90,
    );
    await say(Ayesha, `dm-${owner.userId}`, "Month-end report is ready for you to check.", 45);

    // ---------- bank statement: built from what's in the demo, plus a few lines to sort out ----------
    {
      const fmt = (minor: bigint) => (Number(minor) / 100).toFixed(2);
      const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
      const paid = await admin<{ d: string; a: bigint; n: string; c: string }[]>`
        select p.payment_date::text d, p.amount_minor a, i.number n, c.name c
        from invoice_payments p join invoices i on i.id = p.invoice_id join contacts c on c.id = i.contact_id
        where p.org_id = ${o} and p.reversed_at is null and p.payment_date >= ${day(-30)}
        order by p.payment_date limit 4`;
      const spent = await admin<{ d: string; a: bigint; t: string }[]>`
        select entry_date::text d, amount_minor a, description t from finance_entries
        where org_id = ${o} and kind = 'expense' and deleted_at is null and entry_date >= ${day(-30)}
        order by entry_date limit 4`;
      const open = await admin<{ n: string; owed: bigint; c: string }[]>`
        select i.number n, i.total_minor - i.paid_minor owed, c.name c from invoices i join contacts c on c.id = i.contact_id
        where i.org_id = ${o} and i.status = 'issued' and i.number like 'INV-%' order by i.number limit 1`;
      type Row = { d: string; t: string; out?: bigint; in?: bigint };
      const rows: Row[] = [
        ...paid.map((p) => ({ d: p.d, t: `CEFT ${p.c.toUpperCase()} ${p.n}`, in: BigInt(p.a) })),
        ...spent.map((e) => ({ d: e.d, t: e.t.toUpperCase(), out: BigInt(e.a) })),
        ...open.map((i) => ({
          d: day(-1),
          t: `SLIPS ${i.c.toUpperCase()} ${i.n}`,
          in: BigInt(i.owed),
        })),
        { d: day(-6), t: "SERVICE CHARGE", out: 5000n },
        { d: day(-4), t: "SLT BROADBAND", out: 749000n },
        { d: day(-2), t: "TRANSFER TO SAVINGS A/C", out: 10000000n },
      ].sort((a, b) => a.d.localeCompare(b.d));
      let balance = 150000000n;
      const csv = [
        "Commercial Bank of Ceylon PLC - Statement of Account (demo)",
        "Txn Date,Value Date,Description,Withdrawals,Deposits,Balance",
        `,,Balance B/F,,,${fmt(balance)}`,
        ...rows.map((r) => {
          balance += (r.in ?? 0n) - (r.out ?? 0n);
          return `${dmy(r.d)},${dmy(r.d)},"${r.t}",${r.out ? `"${Number(r.out / 100n).toLocaleString("en-US")}.${String(r.out % 100n).padStart(2, "0")}"` : ""},${r.in ? fmt(r.in) : ""},${fmt(balance)}`;
        }),
      ].join("\n");
      const { id } = await uploadStatement(db, owner, o, {
        accountName: "Commercial Bank current",
        fileName: "commercial-bank-statement.csv",
        text: csv,
      });
      const st = await getStatement(db, owner, o, id);
      if (st.preview?.mapping) await importStatement(db, owner, o, id, st.preview.mapping);
    }

    // ---------- sales pipeline ----------
    {
      const deal = async (
        by: Actor,
        input: Record<string, unknown>,
        stage?: string,
        lostReason?: string,
      ) => {
        const { id } = await createDeal(db, by, o, input);
        if (stage) await moveDeal(db, by, o, id, { stage, lostReason });
        return id;
      };
      const pick = [islandFoods, ceylonTea, greenMart, islandFoods];
      const c = (i: number) => pick[i % pick.length]!.id;
      const carePlan = await deal(
        owner,
        {
          title: "Annual website care plan",
          contactId: c(0),
          value: "180000",
          source: "repeat",
          nextStep: "Send the renewal quote",
          followUpDate: day(2),
          expectedCloseDate: day(20),
        },
        "proposal",
      );
      const loyaltyApp = await deal(
        Kasun,
        {
          title: "Loyalty app for pharmacies",
          contactId: c(1),
          value: "950000",
          source: "referral",
          nextStep: "Demo to the branch managers",
          followUpDate: day(-1),
          expectedCloseDate: day(45),
        },
        "negotiation",
      );
      // follow-ups: one late, two today, more coming up
      await createFollowUp(db, owner, o, {
        title: "Call Island Foods about the renewal",
        kind: "call",
        dueDate: day(-1),
        dealId: carePlan,
      });
      await createFollowUp(db, owner, o, {
        title: "Email the revised care plan quote",
        kind: "email",
        dueDate: day(0),
        dueTime: "16:00",
        dealId: carePlan,
      });
      await createFollowUp(db, owner, o, {
        title: "Visit Ceylon Tea about the staff portal",
        kind: "visit",
        dueDate: day(0),
        contactId: ceylonTea.id,
        notes: "Bring the printed mock-ups.",
      });
      await createFollowUp(db, Kasun, o, {
        title: "Loyalty app demo for the branch managers",
        kind: "meeting",
        dueDate: day(3),
        dueTime: "10:30",
        dealId: loyaltyApp,
      });
      await createFollowUp(db, owner, o, {
        title: "Check in with Green Mart after the launch",
        kind: "call",
        dueDate: day(7),
        contactId: greenMart.id,
        assigneeId: Dilini.userId,
      });

      await deal(Kasun, {
        title: "Online booking for Hill Country Hotel",
        leadName: "Hill Country Hotel",
        leadEmail: "gm@hillcountry.lk",
        leadPhone: "081 222 3344",
        value: "320000",
        source: "website",
        nextStep: "First call",
        followUpDate: day(0),
      });
      await deal(owner, {
        title: "Menu boards and ordering screen",
        leadName: "Kottu Corner (Pvt) Ltd",
        leadPhone: "077 123 4567",
        value: "85000",
        source: "walk_in",
      });
      await deal(
        Ayesha,
        {
          title: "Accounts set-up and training",
          leadName: "Green Valley Plantations",
          leadEmail: "finance@greenvalley.lk",
          value: "140000",
          source: "phone",
          nextStep: "Find out how many users",
          followUpDate: day(3),
        },
        "contacted",
      );
      await deal(
        Kasun,
        {
          title: "Staff portal",
          contactId: c(2),
          value: "260000",
          source: "repeat",
          expectedCloseDate: day(30),
        },
        "contacted",
      );
      await deal(
        owner,
        {
          title: "E-commerce store",
          leadName: "Batik House Galle",
          value: "410000",
          source: "social",
          nextStep: "Waiting for their budget",
          followUpDate: day(6),
        },
        "proposal",
      );
      await deal(
        Kasun,
        { title: "Delivery tracking add-on", contactId: c(0), value: "120000", source: "repeat" },
        "won",
      );
      await deal(
        owner,
        { title: "Brand refresh", contactId: c(3), value: "95000", source: "referral" },
        "won",
      );
      await deal(
        owner,
        {
          title: "School management system",
          leadName: "St. Mary's College",
          value: "600000",
          source: "phone",
        },
        "lost",
        "Chose a cheaper local supplier",
      );
      await deal(Kasun, {
        title: "IT support contract",
        leadName: "Colombo Dental Clinic",
        value: "48000",
        source: "website",
        nextStep: "Visit the clinic",
        followUpDate: day(1),
      });
    }

    // ---------- celebrations: two shared birthdays and a work anniversary around today ----------
    {
      const md = (offset: number) =>
        day(offset).slice(5).split("-").map(Number) as [number, number];
      const [m1, d1] = md(0);
      const [m2, d2] = md(3);
      await admin`update users set birth_month = ${m1}, birth_day = ${d1}, show_birthday = true where id = ${Kasun.userId}`;
      await admin`update users set birth_month = ${m2}, birth_day = ${d2}, show_birthday = true where id = ${Dilini.userId}`;
      await admin`update memberships set created_at = (${day(2)}::date - interval '2 years') + interval '9 hours'
        where org_id = ${o} and user_id = ${Nimali.userId}`;
    }

    // ---------- holidays: Sri Lanka's gazetted days for this year and the next ----------
    for (const year of Object.keys(SRI_LANKA_HOLIDAYS)) {
      await importSriLankaHolidays(db, owner, o, { year, set: "all" });
    }
    const holidayDates = new Set(
      Object.values(SRI_LANKA_HOLIDAYS)
        .flat()
        .map((h) => h.date),
    );

    // ---------- leave: someone away today, more coming up, two requests waiting ----------
    {
      /** The first working day (not a weekend or a holiday) on or after the offset. */
      const weekday = (offset: number) => {
        let o2 = offset;
        while (
          [0, 6].includes(new Date(`${day(o2)}T00:00:00Z`).getUTCDay()) ||
          holidayDates.has(day(o2))
        )
          o2++;
        return o2;
      };
      const ask = async (
        who: Actor,
        type: string,
        from: number,
        length: number,
        extra: Record<string, unknown> = {},
      ) => {
        const start = weekday(from);
        return requestLeave(db, who, o, {
          type,
          startDate: day(start),
          endDate: day(start + length - 1),
          ...extra,
        });
      };
      const away = await ask(Tharindu, "annual", 0, 2, { reason: "Sister's wedding in Galle" });
      await decideLeave(db, owner, o, away.id, { decision: "approve" });
      const next = await ask(Kasun, "annual", 8, 3, { reason: "Family trip to Ella" });
      await decideLeave(db, Nimali, o, next.id, { decision: "approve", note: "Enjoy!" });
      const sick = await ask(Ayesha, "sick", -12, 1);
      await decideLeave(db, owner, o, sick.id, { decision: "approve" });
      await ask(Dilini, "casual", 4, 1, { halfDay: "pm", reason: "Bank appointment" });
      await ask(owner, "annual", 20, 2);
    }

    // ---------- departments: who runs what ----------
    await updateDepartment(db, owner, o, "projects", {
      name: "Operations",
      managerUserId: Kasun.userId,
      active: "on",
    });
    await updateDepartment(db, owner, o, "finance", {
      name: "Finance & Accounting",
      managerUserId: Ayesha.userId,
      active: "on",
    });

    // ---------- People & HR: the staff directory, private details, onboarding ----------
    {
      const { departments } = await listStaff(db, owner, o);
      const dep = (name: string) => departments.find((d) => d.name === name)?.id ?? "";
      const work = (who: Actor, values: Record<string, string>) =>
        updateStaffWork(db, owner, o, who.userId, values);
      await work(owner, {
        jobTitle: "Managing Director",
        employmentType: "full_time",
        startDate: day(-6 * 365),
        workPhone: "011 234 5678",
      });
      await work(Nimali, {
        jobTitle: "Office Manager",
        departmentId: dep("IT & Administration"),
        managerUserId: owner.userId,
        employmentType: "full_time",
        startDate: day(-4 * 365),
        workPhone: "011 234 5679",
      });
      await work(Kasun, {
        jobTitle: "Project Manager",
        departmentId: dep("Operations"),
        managerUserId: owner.userId,
        employmentType: "full_time",
        startDate: day(-3 * 365 - 40),
        workPhone: "077 345 6789",
      });
      await work(Ayesha, {
        jobTitle: "Accountant",
        departmentId: dep("Finance & Accounting"),
        managerUserId: owner.userId,
        employmentType: "full_time",
        startDate: day(-2 * 365),
      });
      await work(Dilini, {
        jobTitle: "UI Designer",
        departmentId: dep("Operations"),
        managerUserId: Kasun.userId,
        employmentType: "full_time",
        startDate: day(-400),
      });
      await work(Tharindu, {
        jobTitle: "Junior Developer",
        departmentId: dep("Operations"),
        managerUserId: Kasun.userId,
        employmentType: "intern",
        startDate: day(-45),
      });
      await updateStaffPrivate(db, owner, o, owner.userId, {
        personalPhone: "077 111 2233",
        homeAddress: "12 Lake Road, Kandy",
        emergencyName: "Sunethra Perera",
        emergencyRelation: "Wife",
        emergencyPhone: "077 444 5566",
      });
      await updateStaffPrivate(db, Dilini, o, Dilini.userId, {
        personalPhone: "071 987 6543",
        emergencyName: "Ruwan Fernando",
        emergencyRelation: "Father",
        emergencyPhone: "071 222 3344",
      });
      // Tharindu joined six weeks ago: half his checklist is done
      await startOnboarding(db, owner, o, Tharindu.userId);
      const [list] = (await getOnboarding(db, owner, o)).checklists;
      for (const step of list?.steps.slice(0, 5) ?? []) {
        await setOnboardingStepDone(db, owner, o, step.id, true);
      }
    }

    // ---------- people waiting to join ----------
    await inviteMember(db, owner, o, {
      email: `sanduni.${o.slice(0, 6)}@demo.onbusinessdesk.local`,
      roleKey: "member",
    });
    await inviteMember(db, owner, o, {
      email: `ravi.accounts.${o.slice(0, 6)}@demo.onbusinessdesk.local`,
      roleKey: "viewer",
    });

    await admin`update organizations set onboarding_auto = true where id = ${o}`;
    console.log(`Done. Sign in as ${owner.email} and pick "Lanka Traders (demo)".`);
  } finally {
    await close();
    await admin.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
