import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  char,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/** One row per business (tenant). */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  baseCurrency: char("base_currency", { length: 3 }).notNull().default("LKR"),
  timezone: text("timezone").notNull().default("Asia/Colombo"),
  // Pilot: plan and seat limit are set by the platform operator (Blueprint §7.1: Starter = 3 seats)
  planKey: text("plan_key").notNull().default("starter"),
  seatLimit: integer("seat_limit").notNull().default(3),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** App-level user profile. id = the Supabase Auth user id. One user can belong to many orgs. */
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  fullName: text("full_name"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Who belongs to which organisation, with which role. */
export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleKey: text("role_key").notNull(), // owner | admin | finance_manager | project_manager | member | viewer
    status: text("status").notNull().default("active"), // active | disabled
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("memberships_org_user_uq").on(t.orgId, t.userId),
    index("memberships_user_idx").on(t.userId),
    check(
      "memberships_role_key_chk",
      sql`${t.roleKey} in ('owner','admin','finance_manager','project_manager','member','viewer')`,
    ),
    check("memberships_status_chk", sql`${t.status} in ('active','disabled')`),
  ],
);

/** Append-only log of important actions. The app role can insert and read, never update or delete. */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actorType: text("actor_type").notNull(), // user | agent | system
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(), // e.g. "org.created", "member.invited"
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    data: jsonb("data")
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [index("audit_events_org_created_idx").on(t.orgId, t.createdAt.desc())],
);

/**
 * Extra permissions the Owner switched on for one person (the "GRANT" cells in the permission sheet),
 * e.g. AI CFO access for a Finance Manager. A grant never adds anything the person's role template doesn't offer.
 */
export const memberPermissionGrants = pgTable(
  "member_permission_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    permissionKey: text("permission_key").notNull(),
    grantedBy: uuid("granted_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("member_grants_org_user_perm_uq").on(t.orgId, t.userId, t.permissionKey)],
);

/**
 * An invitation to join a business. Only a SHA-256 hash of the secret is stored, never the secret itself.
 * A pending, unexpired invitation holds a seat (Blueprint §7.3).
 */
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(), // stored lower-case
    roleKey: text("role_key").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: text("status").notNull().default("pending"), // pending | accepted | revoked
    invitedBy: uuid("invited_by").notNull(),
    acceptedBy: uuid("accepted_by"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("invitations_one_pending_per_email_uq")
      .on(t.orgId, t.email)
      .where(sql`${t.status} = 'pending'`),
    check("invitations_status_chk", sql`${t.status} in ('pending','accepted','revoked')`),
    check(
      "invitations_role_key_chk",
      sql`${t.roleKey} in ('owner','admin','finance_manager','project_manager','member','viewer')`,
    ),
  ],
);

/** Clients and suppliers of a business. */
export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("client"), // client | supplier
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    notes: text("notes"),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("contacts_org_name_idx").on(t.orgId, t.name),
    check("contacts_kind_chk", sql`${t.kind} in ('client','supplier')`),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    // "restrict": a client that has projects can't be deleted
    clientId: uuid("client_id").references(() => contacts.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("active"), // active | on_hold | completed | archived
    startDate: date("start_date"),
    dueDate: date("due_date"),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("projects_org_status_idx").on(t.orgId, t.status),
    index("projects_client_idx").on(t.clientId),
    check("projects_status_chk", sql`${t.status} in ('active','on_hold','completed','archived')`),
  ],
);

/** Who is on which project. This is what the PROJ scope in the permission sheet looks at. */
export const projectMembers = pgTable(
  "project_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("project_members_project_user_uq").on(t.projectId, t.userId),
    index("project_members_org_user_idx").on(t.orgId, t.userId),
  ],
);

/** A piece of work inside a project. */
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("todo"), // todo | in_progress | done
    dueDate: date("due_date"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tasks_project_idx").on(t.projectId),
    index("tasks_org_assignee_status_idx").on(t.orgId, t.assigneeId, t.status),
    check("tasks_status_chk", sql`${t.status} in ('todo','in_progress','done')`),
  ],
);

/** Income and expense categories, per business. Archived categories stay on old records. */
export const financeCategories = pgTable(
  "finance_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // income | expense
    name: text("name").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("finance_categories_org_kind_name_uq").on(t.orgId, t.kind, sql`lower(${t.name})`),
    check("finance_categories_kind_chk", sql`${t.kind} in ('income','expense')`),
  ],
);

/**
 * Money records: income received outside invoices, and expenses (Blueprint FIN-01).
 * Amounts are integer minor units (cents), always positive; `kind` says which way the money went.
 * Records are never deleted: `deleted_at` hides them, so the history and audit trail stay complete.
 */
export const financeEntries = pgTable(
  "finance_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // income | expense
    entryDate: date("entry_date").notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    categoryId: uuid("category_id").references(() => financeCategories.id, {
      onDelete: "restrict",
    }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    reference: text("reference"), // receipt or bill number
    createdBy: uuid("created_by").notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    deletedBy: uuid("deleted_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("finance_entries_org_kind_date_idx").on(t.orgId, t.kind, t.entryDate),
    index("finance_entries_project_idx").on(t.projectId),
    check("finance_entries_kind_chk", sql`${t.kind} in ('income','expense')`),
    check("finance_entries_amount_chk", sql`${t.amountMinor} > 0`),
  ],
);
