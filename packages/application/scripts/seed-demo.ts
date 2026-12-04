/**
 * Fills a DEMO business with realistic sample data, so every page can be previewed:
 * people, clients, suppliers, projects, tasks (with every field), comments, income, expenses,
 * invoices and payments.
 *
 *   pnpm --filter @obd/application seed:demo you@example.com
 *
 * `you@example.com` must already have an account (sign up on the site first). You become the
 * Owner of a new business called "Lanka Traders (demo)". Run it again for another demo business.
 * The demo teammates are placeholders: they cannot sign in.
 *
 * Uses DATABASE_URL_APP (the app's restricted role, so every rule and check applies) and
 * DATABASE_URL_ADMIN (only to look up your account and give the demo more seats), from
 * packages/db/.env. Never run it against a database with real customers.
 */
import { randomUUID } from "node:crypto";
import { createDb } from "@obd/db";
import { config } from "dotenv";
import postgres from "postgres";
import {
  acceptInvitation,
  addProjectMember,
  addTaskComment,
  createContact,
  createEntry,
  createInvoice,
  createOrganization,
  createProject,
  createTask,
  inviteMember,
  issueInvoice,
  listCategories,
  recordPayment,
  setProjectArchived,
  updateProject,
  type Actor,
} from "../src/index";

config({ path: new URL("../../db/.env", import.meta.url).pathname });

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
    console.log(`Creating a demo business for ${owner.email}…`);

    const org = await createOrganization(db, owner, {
      name: "Lanka Traders (demo)",
      primaryColor: "#1e3a5f",
      secondaryColor: "#111827",
    });
    // the demo needs more than the Starter plan's 3 seats
    await admin`update organizations set plan_key = 'growth', seat_limit = 10 where id = ${org.id}`;
    const o = org.id;

    // ---------- people ----------
    const people = [
      ["Nimali Perera", "admin"],
      ["Kasun Silva", "project_manager"],
      ["Dilini Fernando", "member"],
      ["Tharindu Jayasuriya", "member"],
      ["Ayesha Rahman", "finance_manager"],
    ] as const;
    type Name = "Nimali" | "Kasun" | "Dilini" | "Tharindu" | "Ayesha";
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
    const islandFoods = await contact(
      "client",
      "Island Foods (Pvt) Ltd",
      "accounts@islandfoods.lk",
      "+94 11 234 5678",
      "Pays within 30 days.",
    );
    const ceylonTea = await contact(
      "client",
      "Ceylon Tea Exports",
      "finance@ceylontea.lk",
      "+94 81 222 3344",
    );
    const greenMart = await contact(
      "client",
      "Green Mart Supermarkets",
      "ap@greenmart.lk",
      "+94 11 555 0101",
      "Prefers invoices in PDF by email.",
    );
    const harbour = await contact(
      "client",
      "Harbour Logistics",
      "billing@harbourlog.lk",
      "+94 91 223 4455",
    );
    await contact("client", "Kandy Crafts", "hello@kandycrafts.lk", "+94 81 777 8899");
    const printHouse = await contact(
      "supplier",
      "Colombo Print House",
      "orders@cmbprint.lk",
      "+94 11 432 1000",
    );
    const cloudHost = await contact(
      "supplier",
      "LankaCloud Hosting",
      "billing@lankacloud.lk",
      "+94 11 600 6000",
    );

    // ---------- projects ----------
    const project = async (
      name: string,
      clientId: string,
      startDate: string,
      dueDate: string,
      description: string,
      members: Actor[],
    ) => {
      const p = await createProject(db, owner, o, {
        name,
        clientId,
        startDate,
        dueDate,
        description,
      });
      for (const m of members) await addProjectMember(db, owner, o, p.id, m.userId);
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
    const tracking = await project(
      "Shipment tracking portal",
      harbour.id,
      day(-90),
      day(-20),
      "A portal where Harbour Logistics customers track their containers.",
      [Kasun, Tharindu],
    );
    await updateProject(db, owner, o, tracking, {
      name: "Shipment tracking portal",
      clientId: harbour.id,
      startDate: day(-90),
      dueDate: day(-20),
      description: "A portal where Harbour Logistics customers track their containers.",
      status: "completed",
    });
    const old = await project(
      "2025 catalogue print",
      islandFoods.id,
      day(-200),
      day(-150),
      "Printed product catalogue for 2025.",
      [Nimali],
    );
    await setProjectArchived(db, owner, o, old, true);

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
        status: "todo",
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
        status: "todo",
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
        priority: "medium",
        progress: 90,
        estimate: "10h",
        due: 1,
        reporter: Nimali,
        who: [Dilini],
      },
      {
        p: website,
        title: "Set up hosting and SSL",
        status: "todo",
        priority: "low",
        tag: "dev",
        estimate: "2h",
        due: 11,
        reporter: Kasun,
        who: [],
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
        status: "todo",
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
        status: "todo",
        priority: "medium",
        tag: "qa",
        estimate: "6h",
        due: 25,
        reporter: Kasun,
        who: [],
      },
      {
        p: app,
        title: "Push notifications for order status",
        status: "todo",
        priority: "low",
        tag: "dev",
        estimate: "8h",
        due: 30,
        reporter: Kasun,
        who: [Tharindu],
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
        priority: "medium",
        tag: "qa",
        progress: 100,
        estimate: "8h",
        due: -22,
        reporter: Kasun,
        who: [Kasun],
      },
    ];
    // the business owner gets a couple of their own tasks too
    await addProjectMember(db, owner, o, website, owner.userId).catch(() => undefined);
    tasks.push(
      {
        p: website,
        title: "Approve the home page design",
        status: "todo",
        priority: "high",
        estimate: "30m",
        due: 0,
        reporter: Nimali,
        who: [owner],
      },
      {
        p: website,
        title: "Send the client the staging link",
        status: "todo",
        priority: "medium",
        estimate: "15m",
        due: 2,
        reporter: Kasun,
        who: [owner],
      },
    );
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
    }

    // ---------- money ----------
    const cats = async (kind: "income" | "expense") =>
      Object.fromEntries((await listCategories(db, owner, o, kind)).map((c) => [c.name, c.id]));
    const inc = await cats("income");
    const exp = await cats("expense");
    const pick = (m: Record<string, string>, i: number) =>
      Object.values(m)[i % Object.keys(m).length];
    const entries: [string, string, string, number, (string | undefined)?, string?][] = [
      ["expense", "Printing: brand guide proofs", "18500.00", -12, printHouse.id, brand],
      ["expense", "Cloud hosting (monthly)", "12900.00", -6, cloudHost.id],
      ["expense", "Office internet", "8990.00", -4],
      ["expense", "Taxi to client meeting", "2350.00", -2, undefined, website],
      ["expense", "Stock photos", "6400.00", -20, undefined, website],
      ["expense", "Cloud hosting (monthly)", "12900.00", -36, cloudHost.id],
      ["income", "Consulting session", "35000.00", -9, ceylonTea.id],
      ["income", "Website maintenance retainer", "45000.00", -15, islandFoods.id],
      ["income", "Website maintenance retainer", "45000.00", -45, islandFoods.id],
    ];
    for (const [
      i,
      [kind, description, amount, offset, contactId, projectId],
    ] of entries.entries()) {
      await createEntry(db, owner, o, kind as "income" | "expense", {
        entryDate: day(offset),
        amount,
        description,
        categoryId: pick(kind === "income" ? inc : exp, i),
        contactId,
        projectId,
      });
    }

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
        notes: "Thank you for your business.",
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
          reference: "SLIPS",
        });
      }
    };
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
    await invoice(
      islandFoods.id,
      website,
      20,
      [["Website revamp: build phase (part 1)", "1", "180000"]],
      -10,
      [["90000", -1]],
    );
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
    await invoice(greenMart.id, app, 30, [["Mobile app: discovery workshop", "2", "45000"]], 0);
    await invoice(harbour.id, tracking, 15, [["Tracking portal: final handover", "1", "95000"]]);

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
