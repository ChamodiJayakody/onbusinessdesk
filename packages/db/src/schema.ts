import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  char,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/** One row per business (tenant). */
export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    baseCurrency: char("base_currency", { length: 3 }).notNull().default("LKR"),
    /** What the business sells: services (projects, hours), products, or both. Shapes menus. */
    offering: text("offering").notNull().default("both"),
    // start an onboarding checklist from the template when someone joins through an invitation
    onboardingAuto: boolean("onboarding_auto").notNull().default(true),
    // true once the business has its own onboarding template (onboarding_template_steps)
    onboardingCustom: boolean("onboarding_custom").notNull().default(false),
    timezone: text("timezone").notNull().default("Asia/Colombo"),
    // Pilot: plan and seat limit are set by the platform operator (Blueprint §7.1: Starter = 3 seats)
    planKey: text("plan_key").notNull().default("starter"),
    seatLimit: integer("seat_limit").notNull().default(3),
    // Branding from the setup wizard. Null colours/logo mean "use the onbusinessdesk look".
    logoPng: text("logo_png"), // data URL of a 256 x 256 PNG, checked by @obd/domain checkLogoDataUrl
    primaryColor: text("primary_color"), // #rrggbb
    secondaryColor: text("secondary_color"), // #rrggbb
    // Sri Lanka VAT (IRD tax invoice format from July 2026). Off until the business turns it on.
    vatRegistered: boolean("vat_registered").notNull().default(false),
    tin: text("tin"), // 9-digit Taxpayer Identification Number
    address: text("address"),
    phone: text("phone"),
    /** The QQQQ part of tax invoice numbers (YYMMM_QQQQ_XXXXX): 1-15 letters or digits. */
    invoiceSeriesCode: text("invoice_series_code").notNull().default("MAIN"),
    /** The invoice template new invoices start with: "standard", "lk_vat" or a saved template's id. */
    defaultInvoiceTemplate: text("default_invoice_template").notNull().default("standard"),
    /** How clients are usually charged for work: "fixed" (a price per job) or "hourly" (time × rate). */
    timeBilling: text("time_billing").notNull().default("fixed"),
    /** Leave days a year per kind ({annual, casual, sick}); read with @obd/domain readAllowances. */
    leaveAllowances: jsonb("leave_allowances")
      .notNull()
      .default(sql`'{"annual":14,"casual":7,"sick":7}'::jsonb`),
    /** Which days count as working days for leave: "mon_fri", "mon_sat_half" or "mon_sat". */
    workWeek: text("work_week").notNull().default("mon_fri"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("organizations_primary_color_chk", sql`${t.primaryColor} ~ '^#[0-9a-fA-F]{6}$'`),
    check("organizations_time_billing_chk", sql`${t.timeBilling} in ('fixed','hourly')`),
    check(
      "organizations_work_week_chk",
      sql`${t.workWeek} in ('mon_fri','mon_sat_half','mon_sat')`,
    ),
    check("organizations_secondary_color_chk", sql`${t.secondaryColor} ~ '^#[0-9a-fA-F]{6}$'`),
    check("organizations_logo_size_chk", sql`length(${t.logoPng}) <= 170000`),
    check("organizations_tin_chk", sql`${t.tin} ~ '^[0-9]{9}$'`),
    check("organizations_series_chk", sql`${t.invoiceSeriesCode} ~ '^[A-Z0-9]{1,15}$'`),
    check("organizations_offering_chk", sql`${t.offering} in ('services','products','both')`),
  ],
);

/** App-level user profile. id = the Supabase Auth user id. One user can belong to many orgs. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull().unique(),
    fullName: text("full_name"),
    // profile photo: data URL of a 256 x 256 PNG, checked like business logos (checkLogoDataUrl)
    avatarPng: text("avatar_png"),
    // birthday for the team's celebrations: day and month only (no year), and only shown to
    // teammates when the person turns it on
    birthMonth: smallint("birth_month"),
    birthDay: smallint("birth_day"),
    showBirthday: boolean("show_birthday").notNull().default(false),
    /** A short email each morning with what needs them (when the business sends email). */
    dailyEmail: boolean("daily_email").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      "users_birthday_chk",
      sql`(${t.birthMonth} is null) = (${t.birthDay} is null) and (${t.birthMonth} is null or (${t.birthMonth} between 1 and 12 and ${t.birthDay} between 1 and 31))`,
    ),
  ],
);

/**
 * A role a business makes itself (Team & access → Roles), with its own permissions. People with one
 * keep `member` as their built-in role, plus `custom_role_id` on their membership.
 */
export const customRoles = pgTable(
  "custom_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    // { "<permission key>": "ALL" | "PROJ" | "OWN" | "LINKED" }, checked by the app
    permissions: jsonb("permissions").$type<Record<string, string>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("custom_roles_org_name_uq").on(t.orgId, sql`lower(${t.name})`),
    check("custom_roles_name_chk", sql`length(trim(${t.name})) between 1 and 40`),
    check("custom_roles_description_chk", sql`length(${t.description}) <= 200`),
  ],
);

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
    // a custom role, for people whose role_key is "member" (their permissions come from it)
    customRoleId: uuid("custom_role_id").references(() => customRoles.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("active"), // active | disabled
    // a photo the business adds for this person (Team & access), shown when they have none of
    // their own: data URL of a 256 x 256 PNG, checked like logos
    photoPng: text("photo_png"),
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
    check("memberships_photo_size_chk", sql`length(${t.photoPng}) <= 170000`),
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
    // invite with a custom role (role_key is then "member"); cleared if the role is deleted
    customRoleId: uuid("custom_role_id").references(() => customRoles.id, { onDelete: "set null" }),
    tokenHash: text("token_hash").notNull(),
    // The link's secret, kept so admins can copy the link again later. Joining also needs the
    // one-time access code (codeHash), which is never stored readable.
    linkSecret: text("link_secret"),
    // One-time access code the admin hands over separately from the link (sha256, never the code itself)
    codeHash: text("code_hash"),
    codeAttempts: integer("code_attempts").notNull().default(0), // wrong tries since the code was made
    codeGeneratedAt: timestamp("code_generated_at", { withTimezone: true }),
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
    address: text("address"),
    tin: text("tin"), // the buyer's 9-digit TIN, printed on tax invoices
    notes: text("notes"),
    /** The client's logo: data URL of a 256 x 256 PNG, checked by @obd/domain checkLogoDataUrl. */
    logoPng: text("logo_png"),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("contacts_org_name_idx").on(t.orgId, t.name),
    check("contacts_kind_chk", sql`${t.kind} in ('client','supplier')`),
    check("contacts_tin_chk", sql`${t.tin} ~ '^[0-9]{9}$'`),
    check("contacts_logo_size_chk", sql`length(${t.logoPng}) <= 170000`),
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
    /** What an hour of work on this project is billed at, in minor units (cents). */
    hourlyRateMinor: bigint("hourly_rate_minor", { mode: "bigint" }),
    /** "hourly" or "fixed"; empty = the business's usual way (organizations.time_billing). */
    billingMethod: text("billing_method"),
    /** The project's colour (#rrggbb): its client takes it, and its tasks, invoices… show a strip. */
    color: text("color"),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("projects_org_status_idx").on(t.orgId, t.status),
    index("projects_client_idx").on(t.clientId),
    check("projects_status_chk", sql`${t.status} in ('active','on_hold','completed','archived')`),
    check("projects_rate_chk", sql`${t.hourlyRateMinor} >= 0`),
    check("projects_billing_method_chk", sql`${t.billingMethod} in ('fixed','hourly')`),
    check("projects_color_chk", sql`${t.color} ~ '^#[0-9a-f]{6}$'`),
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
    /** This person's hourly rate on this project, if different from the project's rate. */
    hourlyRateMinor: bigint("hourly_rate_minor", { mode: "bigint" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("project_members_project_user_uq").on(t.projectId, t.userId),
    index("project_members_org_user_idx").on(t.orgId, t.userId),
    check("project_members_rate_chk", sql`${t.hourlyRateMinor} >= 0`),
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
    /** Task ID shown to people ("T-12"): counts up per business and is never reused. */
    number: integer("number").notNull(),
    /** Set on a sub-task: the task it belongs to (same project; one level deep). */
    parentTaskId: uuid("parent_task_id").references((): AnyPgColumn => tasks.id, {
      onDelete: "cascade",
    }),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status").notNull().default("todo"), // todo | in_progress | in_review | done
    priority: text("priority").notNull().default("medium"), // low | medium | high | urgent
    tag: text("tag"), // dev | qa
    progress: integer("progress").notNull().default(0), // 0..100
    estimateMinutes: integer("estimate_minutes"),
    dueDate: date("due_date"),
    /** Who asked for the work and checks it is done (defaults to whoever created the task). */
    reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tasks_project_idx").on(t.projectId),
    index("tasks_parent_idx").on(t.parentTaskId),
    uniqueIndex("tasks_org_number_uq").on(t.orgId, t.number),
    check("tasks_status_chk", sql`${t.status} in ('todo','in_progress','in_review','done')`),
    check("tasks_priority_chk", sql`${t.priority} in ('low','medium','high','urgent')`),
    check("tasks_tag_chk", sql`${t.tag} in ('dev','qa')`),
    check("tasks_progress_chk", sql`${t.progress} between 0 and 100`),
    check("tasks_estimate_chk", sql`${t.estimateMinutes} between 0 and 100000`),
  ],
);

/** The people working on a task (a task can have several). */
export const taskAssignees = pgTable(
  "task_assignees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("task_assignees_task_user_uq").on(t.taskId, t.userId),
    index("task_assignees_org_user_idx").on(t.orgId, t.userId),
  ],
);

/** Comments on a task, oldest first. */
export const taskComments = pgTable(
  "task_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("task_comments_task_idx").on(t.taskId),
    check("task_comments_body_chk", sql`length(${t.body}) between 1 and 4000`),
  ],
);

/**
 * Time spent on a task. A running timer has `startedAt` and no `endedAt` (and no minutes yet);
 * a stopped timer or a typed-in entry has `minutes`. Once billed (`invoiceId` set) an entry is
 * locked by the database: only the link to the invoice may change (a voided invoice frees it).
 */
export const timeEntries = pgTable(
  "time_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    /** The day the work was done, in the business's time zone. */
    entryDate: date("entry_date").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    minutes: integer("minutes"),
    note: text("note"),
    billable: boolean("billable").notNull().default(true),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("time_entries_org_date_idx").on(t.orgId, t.entryDate),
    index("time_entries_project_idx").on(t.projectId),
    index("time_entries_task_idx").on(t.taskId),
    index("time_entries_invoice_idx").on(t.invoiceId),
    // one running timer per person per business
    uniqueIndex("time_entries_running_uq")
      .on(t.orgId, t.userId)
      .where(sql`${t.endedAt} is null and ${t.startedAt} is not null`),
    check("time_entries_minutes_chk", sql`${t.minutes} between 1 and 1440`),
    check(
      "time_entries_shape_chk",
      sql`(${t.startedAt} is not null and ${t.endedAt} is null and ${t.minutes} is null) or ${t.minutes} is not null`,
    ),
    check("time_entries_note_chk", sql`length(${t.note}) <= 500`),
  ],
);

/**
 * Meetings and other events on the business calendar. `allDay` events keep their dates in
 * `startsAt` / `endsAt` as midnight in the business's time zone (the end is the last day, inclusive).
 * Who sees an event: everyone in the business ("everyone") or only the people invited and the
 * person who made it ("invited").
 */
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    /** A place or a meeting link. */
    location: text("location"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").notNull().default(false),
    visibility: text("visibility").notNull().default("everyone"), // everyone | invited
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("calendar_events_org_starts_idx").on(t.orgId, t.startsAt),
    check("calendar_events_title_chk", sql`length(${t.title}) between 2 and 200`),
    check("calendar_events_desc_chk", sql`length(${t.description}) <= 4000`),
    check("calendar_events_location_chk", sql`length(${t.location}) <= 300`),
    check("calendar_events_time_chk", sql`${t.endsAt} >= ${t.startsAt}`),
    check("calendar_events_visibility_chk", sql`${t.visibility} in ('everyone','invited')`),
  ],
);

/** The people invited to an event. */
export const calendarEventAttendees = pgTable(
  "calendar_event_attendees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => calendarEvents.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("calendar_event_attendees_uq").on(t.eventId, t.userId),
    index("calendar_event_attendees_user_idx").on(t.orgId, t.userId),
  ],
);

/**
 * Chat conversations: one "general" room per business, one room per project, and direct
 * messages between two people (dmUserA < dmUserB, so a pair has one conversation).
 */
export const chatConversations = pgTable(
  "chat_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // general | project | direct | group
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    /** A group's name (groups only). */
    title: text("title"),
    /** Who made the group (groups only). */
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    dmUserA: uuid("dm_user_a").references(() => users.id, { onDelete: "cascade" }),
    dmUserB: uuid("dm_user_b").references(() => users.id, { onDelete: "cascade" }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("chat_conversations_general_uq")
      .on(t.orgId)
      .where(sql`${t.kind} = 'general'`),
    uniqueIndex("chat_conversations_project_uq")
      .on(t.projectId)
      .where(sql`${t.kind} = 'project'`),
    uniqueIndex("chat_conversations_direct_uq")
      .on(t.orgId, t.dmUserA, t.dmUserB)
      .where(sql`${t.kind} = 'direct'`),
    check("chat_conversations_kind_chk", sql`${t.kind} in ('general','project','direct','group')`),
    check(
      "chat_conversations_shape_chk",
      sql`(${t.kind} = 'general' and ${t.projectId} is null and ${t.dmUserA} is null)
       or (${t.kind} = 'project' and ${t.projectId} is not null and ${t.dmUserA} is null)
       or (${t.kind} = 'direct' and ${t.projectId} is null and ${t.dmUserA} is not null and ${t.dmUserB} is not null and ${t.dmUserA} < ${t.dmUserB})
       or (${t.kind} = 'group' and ${t.projectId} is null and ${t.dmUserA} is null and ${t.title} is not null)`,
    ),
  ],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    /** A deleted message keeps its place ("message deleted") but loses its text. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("chat_messages_conversation_idx").on(t.conversationId, t.createdAt),
    check("chat_messages_body_chk", sql`length(${t.body}) <= 4000`),
  ],
);

/** How far each person has read in each conversation (for unread counts). */
/** Who is in a chat group (made by an Owner, Admin or manager, with any people they choose). */
export const chatGroupMembers = pgTable(
  "chat_group_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedAt: createdAt(),
  },
  (t) => [
    uniqueIndex("chat_group_members_uq").on(t.conversationId, t.userId),
    index("chat_group_members_user_idx").on(t.orgId, t.userId),
  ],
);

export const chatReads = pgTable(
  "chat_reads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => chatConversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("chat_reads_uq").on(t.conversationId, t.userId),
    index("chat_reads_user_idx").on(t.orgId, t.userId),
  ],
);

/**
 * A sales opportunity on the pipeline board: a possible job for a client or a lead who isn't a
 * client yet. It moves through stages until it's won (then it can become a quote and a project)
 * or lost. `position` orders the cards within a stage column.
 */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    /** Who it's for, when they aren't a client in the app yet. */
    leadName: text("lead_name"),
    leadEmail: text("lead_email"),
    leadPhone: text("lead_phone"),
    valueMinor: bigint("value_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    currency: text("currency").notNull(),
    stage: text("stage").notNull().default("lead"),
    position: doublePrecision("position").notNull().default(0),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    source: text("source"),
    expectedCloseDate: date("expected_close_date"),
    nextStep: text("next_step"),
    followUpDate: date("follow_up_date"),
    notes: text("notes"),
    lostReason: text("lost_reason"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    quoteId: uuid("quote_id").references(() => quotes.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("deals_org_stage_idx").on(t.orgId, t.stage, t.position),
    index("deals_contact_idx").on(t.contactId),
    check(
      "deals_stage_chk",
      sql`${t.stage} in ('lead','contacted','proposal','negotiation','won','lost')`,
    ),
    check("deals_title_chk", sql`length(${t.title}) between 2 and 200`),
    check("deals_value_chk", sql`${t.valueMinor} >= 0`),
    check("deals_notes_chk", sql`length(${t.notes}) <= 4000`),
    check(
      "deals_source_chk",
      sql`${t.source} in ('referral','website','walk_in','phone','social','repeat','other')`,
    ),
    check("deals_who_chk", sql`${t.contactId} is not null or ${t.leadName} is not null`),
    check("deals_closed_chk", sql`(${t.stage} in ('won','lost')) = (${t.closedAt} is not null)`),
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

/**
 * Invoices (Blueprint FIN-01/02). Lifecycle: draft → issued → partly_paid → paid, or void.
 * A draft has no number. Issuing assigns the next INV-0001 style number (no gaps) and locks
 * the amounts: database triggers (migration 0013) refuse to change an invoice once it is issued.
 * Totals are stored so lists don't recompute every line; they're always written from the lines.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    number: text("number"), // null while draft
    status: text("status").notNull().default("draft"),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "restrict" }),
    issueDate: date("issue_date"), // set when issued
    /** Date of supply (tax invoices show it apart from the invoice date). Defaults to the issue date. */
    supplyDate: date("supply_date"),
    dueDate: date("due_date").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    notes: text("notes"),
    subtotalMinor: bigint("subtotal_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    taxMinor: bigint("tax_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    totalMinor: bigint("total_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    paidMinor: bigint("paid_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    createdBy: uuid("created_by").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    issuedBy: uuid("issued_by"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by"),
    voidReason: text("void_reason"),
    /** The template it is drawn with: "standard", "lk_vat" or a saved template's id. */
    template: text("template").notNull().default("standard"),
    // Frozen when issued, so the legal document never changes if the business or client is edited later.
    /** The template's look as it was when issued (title, colour, logo, footer…). */
    templateSnapshot: jsonb("template_snapshot"),
    taxInvoice: boolean("tax_invoice").notNull().default(false),
    sellerName: text("seller_name"),
    sellerTin: text("seller_tin"),
    sellerAddress: text("seller_address"),
    sellerPhone: text("seller_phone"),
    buyerName: text("buyer_name"),
    buyerTin: text("buyer_tin"),
    buyerAddress: text("buyer_address"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("invoices_org_number_uq").on(t.orgId, t.number),
    index("invoices_org_status_idx").on(t.orgId, t.status),
    index("invoices_contact_idx").on(t.contactId),
    index("invoices_project_idx").on(t.projectId),
    check(
      "invoices_status_chk",
      sql`${t.status} in ('draft','issued','partly_paid','paid','void')`,
    ),
    check("invoices_number_chk", sql`(${t.status} = 'draft') = (${t.number} is null)`),
    check(
      "invoices_amounts_chk",
      sql`${t.subtotalMinor} >= 0 and ${t.taxMinor} >= 0 and ${t.totalMinor} = ${t.subtotalMinor} + ${t.taxMinor} and ${t.paidMinor} between 0 and ${t.totalMinor}`,
    ),
  ],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    description: text("description").notNull(),
    quantityHundredths: bigint("quantity_hundredths", { mode: "bigint" }).notNull(), // 1.5 → 150
    unitPriceMinor: bigint("unit_price_minor", { mode: "bigint" }).notNull(),
    taxRateBp: integer("tax_rate_bp").notNull().default(0), // 18 % → 1800
    subtotalMinor: bigint("subtotal_minor", { mode: "bigint" }).notNull(),
    taxMinor: bigint("tax_minor", { mode: "bigint" }).notNull(),
    /** The product or service the line was picked from (products come out of stock on issue). */
    itemId: uuid("item_id").references(() => items.id, { onDelete: "set null" }),
  },
  (t) => [
    index("invoice_lines_invoice_idx").on(t.invoiceId, t.position),
    check(
      "invoice_lines_values_chk",
      sql`${t.quantityHundredths} > 0 and ${t.unitPriceMinor} >= 0 and ${t.taxRateBp} between 0 and 10000 and ${t.subtotalMinor} >= 0 and ${t.taxMinor} >= 0`,
    ),
  ],
);

/** Products and services a business sells, so quotes and invoices are quick to fill in. */
export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("service"), // service | product
    name: text("name").notNull(),
    description: text("description"),
    unit: text("unit"), // e.g. "hour", "page", "item"
    unitPriceMinor: bigint("unit_price_minor", { mode: "bigint" }).notNull(),
    taxRateBp: integer("tax_rate_bp").notNull().default(0),
    /** A product's picture: data URL of a 256 x 256 PNG (same checks as the business logo). */
    imagePng: text("image_png"),
    /** Stock is counted for this product (turned on when stock is first received). */
    trackStock: boolean("track_stock").notNull().default(false),
    /** Warn when stock on hand is at or below this (null: no warning). */
    lowStockAt: integer("low_stock_at"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("items_org_idx").on(t.orgId),
    uniqueIndex("items_org_name_uq").on(t.orgId, sql`lower(${t.name})`),
    check("items_kind_chk", sql`${t.kind} in ('service','product')`),
    check("items_image_size_chk", sql`length(${t.imagePng}) <= 170000`),
    check("items_low_stock_chk", sql`${t.lowStockAt} between 0 and 1000000`),
    check(
      "items_values_chk",
      sql`${t.unitPriceMinor} >= 0 and ${t.taxRateBp} between 0 and 10000 and length(${t.name}) between 1 and 120`,
    ),
  ],
);

/**
 * A sale at the counter: one customer's basket, paid in one go. Its lines are item_sales rows.
 * The money is one income record (after any discount). Undoing the sale undoes every line and
 * its income record, and puts the stock back. Numbered R-000001, R-000002… per business.
 */
export const counterReceipts = pgTable(
  "counter_receipts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    /** A client the sale is for (optional; walk-in customers have none). */
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    /** cash | card | bank_transfer | online | other */
    paymentMethod: text("payment_method").notNull().default("cash"),
    /** The lines added up, tax included, before the discount. */
    subtotalMinor: bigint("subtotal_minor", { mode: "bigint" }).notNull(),
    discountMinor: bigint("discount_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    /** Cash handed over, when paid in cash and entered (the change is this minus the total). */
    tenderedMinor: bigint("tendered_minor", { mode: "bigint" }),
    currency: char("currency", { length: 3 }).notNull(),
    soldOn: date("sold_on").notNull(),
    note: text("note"),
    financeEntryId: uuid("finance_entry_id").references(() => financeEntries.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneBy: uuid("undone_by"),
  },
  (t) => [
    uniqueIndex("counter_receipts_org_seq_uq").on(t.orgId, t.seq),
    index("counter_receipts_org_day_idx").on(t.orgId, t.soldOn),
    check(
      "counter_receipts_method_chk",
      sql`${t.paymentMethod} in ('cash','card','bank_transfer','online','other')`,
    ),
    check(
      "counter_receipts_money_chk",
      sql`${t.subtotalMinor} >= 0 and ${t.discountMinor} >= 0 and ${t.discountMinor} <= ${t.subtotalMinor} and ${t.totalMinor} = ${t.subtotalMinor} - ${t.discountMinor} and (${t.tenderedMinor} is null or ${t.tenderedMinor} >= ${t.totalMinor})`,
    ),
    check("counter_receipts_note_chk", sql`length(${t.note}) <= 300`),
  ],
);

/**
 * A sale at the counter ("sold 3 of this book"). Each one is also an income record (the money)
 * and, once stock is kept, a stock movement. Undoing a sale removes its income record too.
 */
export const itemSales = pgTable(
  "item_sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** The sale (basket) this line belongs to. */
    receiptId: uuid("receipt_id")
      .notNull()
      .references(() => counterReceipts.id, { onDelete: "cascade" }),
    /** Its place on the receipt (1, 2, 3…). */
    line: integer("line").notNull().default(1),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    quantity: integer("quantity").notNull(),
    /** The price at the time of the sale (prices change later). */
    unitPriceMinor: bigint("unit_price_minor", { mode: "bigint" }).notNull(),
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    soldOn: date("sold_on").notNull(),
    financeEntryId: uuid("finance_entry_id").references(() => financeEntries.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoneBy: uuid("undone_by"),
  },
  (t) => [
    index("item_sales_org_item_idx").on(t.orgId, t.itemId),
    index("item_sales_receipt_idx").on(t.receiptId),
    index("item_sales_org_day_idx").on(t.orgId, t.soldOn),
    check("item_sales_quantity_chk", sql`${t.quantity} between 1 and 100000`),
    check("item_sales_money_chk", sql`${t.unitPriceMinor} >= 0 and ${t.totalMinor} >= 0`),
  ],
);

/**
 * Every change to a product's stock: received (in), sold at the counter (sale), a sale undone
 * (undo), sold on an invoice (invoice), or corrected by hand (adjust: a recount, damage, loss). Stock on hand is the sum of
 * the quantities, so history and the count can never disagree.
 */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(), // in | sale | undo | adjust | invoice
    /** Positive adds stock, negative takes it out. */
    quantity: integer("quantity").notNull(),
    movedOn: date("moved_on").notNull(),
    note: text("note"),
    /** Stock in: who it came from. */
    supplierId: uuid("supplier_id").references(() => contacts.id, { onDelete: "set null" }),
    /** Stock in: what it cost, recorded as an expense too. */
    costMinor: bigint("cost_minor", { mode: "bigint" }),
    financeEntryId: uuid("finance_entry_id").references(() => financeEntries.id, {
      onDelete: "set null",
    }),
    saleId: uuid("sale_id").references(() => itemSales.id, { onDelete: "set null" }),
    /** Sold on an invoice: taken out when it is issued, put back (kind undo) if it is voided. */
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_moves_org_item_idx").on(t.orgId, t.itemId),
    check("stock_moves_kind_chk", sql`${t.kind} in ('in','sale','undo','adjust','invoice')`),
    index("stock_moves_invoice_idx").on(t.invoiceId),
    check("stock_moves_quantity_chk", sql`${t.quantity} <> 0 and abs(${t.quantity}) <= 1000000`),
    check("stock_moves_cost_chk", sql`${t.costMinor} >= 0`),
  ],
);

/**
 * A quote (estimate) sent to a client before the work. Drafts can change; once sent its number,
 * client, dates and lines are fixed. Accepting it can turn it into a draft invoice (invoice_id).
 */
export const quotes = pgTable(
  "quotes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    number: text("number"), // null while draft
    status: text("status").notNull().default("draft"), // draft | sent | accepted | declined
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "restrict" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "restrict" }),
    issueDate: date("issue_date"), // set when sent
    validUntil: date("valid_until").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    notes: text("notes"),
    subtotalMinor: bigint("subtotal_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    taxMinor: bigint("tax_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    totalMinor: bigint("total_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    sentBy: uuid("sent_by"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: uuid("decided_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("quotes_org_number_uq").on(t.orgId, t.number),
    index("quotes_org_status_idx").on(t.orgId, t.status),
    index("quotes_contact_idx").on(t.contactId),
    index("quotes_project_idx").on(t.projectId),
    check("quotes_status_chk", sql`${t.status} in ('draft','sent','accepted','declined')`),
    check("quotes_number_chk", sql`(${t.status} = 'draft') = (${t.number} is null)`),
    check(
      "quotes_amounts_chk",
      sql`${t.subtotalMinor} >= 0 and ${t.taxMinor} >= 0 and ${t.totalMinor} = ${t.subtotalMinor} + ${t.taxMinor}`,
    ),
  ],
);

export const quoteLines = pgTable(
  "quote_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    description: text("description").notNull(),
    quantityHundredths: bigint("quantity_hundredths", { mode: "bigint" }).notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "bigint" }).notNull(),
    taxRateBp: integer("tax_rate_bp").notNull().default(0),
    subtotalMinor: bigint("subtotal_minor", { mode: "bigint" }).notNull(),
    taxMinor: bigint("tax_minor", { mode: "bigint" }).notNull(),
    /** The product or service the line was picked from; carried onto the invoice. */
    itemId: uuid("item_id").references(() => items.id, { onDelete: "set null" }),
  },
  (t) => [
    index("quote_lines_quote_idx").on(t.quoteId, t.position),
    check(
      "quote_lines_values_chk",
      sql`${t.quantityHundredths} > 0 and ${t.unitPriceMinor} >= 0 and ${t.taxRateBp} between 0 and 10000 and ${t.subtotalMinor} >= 0 and ${t.taxMinor} >= 0`,
    ),
  ],
);

/** The last quote number used by each business ("QUO-0001"). */
export const quoteCounters = pgTable("quote_counters", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  lastNumber: integer("last_number").notNull(),
});

/**
 * Invoice templates a business saved (the built-in "Standard" and "Sri Lanka tax invoice" live in
 * code, see @obd/domain invoice-templates). `kind` decides the legal layout; the rest is the look.
 */
export const invoiceTemplates = pgTable(
  "invoice_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("standard"), // standard | lk_vat
    title: text("title").notNull().default("Invoice"), // ignored for lk_vat ("TAX INVOICE")
    accentColor: text("accent_color"), // #rrggbb, null = the business's primary colour
    showLogo: boolean("show_logo").notNull().default(true),
    showAmountInWords: boolean("show_amount_in_words").notNull().default(false),
    defaultNotes: text("default_notes"),
    footer: text("footer"),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("invoice_templates_org_idx").on(t.orgId),
    check("invoice_templates_kind_chk", sql`${t.kind} in ('standard','lk_vat')`),
    check("invoice_templates_accent_chk", sql`${t.accentColor} ~ '^#[0-9a-fA-F]{6}$'`),
    check("invoice_templates_name_chk", sql`length(${t.name}) between 2 and 60`),
  ],
);

/** The last invoice number used by each business. Updated in the same transaction as the issue. */
export const invoiceCounters = pgTable("invoice_counters", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  lastNumber: integer("last_number").notNull(),
  /** The XXXXX of tax invoice numbers: continues from the last tax invoice. */
  lastTaxNumber: integer("last_tax_number").notNull().default(0),
});

/**
 * Money received against an issued invoice (Blueprint FIN-03). Never edited or deleted:
 * a mistake is undone by reversing the payment (reversed_at), which keeps the history.
 * The invoice's paid_minor and status are updated in the same transaction.
 */
export const invoicePayments = pgTable(
  "invoice_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    paymentDate: date("payment_date").notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    method: text("method").notNull(),
    reference: text("reference"), // bank reference, cheque number…
    recordedBy: uuid("recorded_by").notNull(),
    reversedAt: timestamp("reversed_at", { withTimezone: true }),
    reversedBy: uuid("reversed_by"),
    reverseReason: text("reverse_reason"),
    createdAt: createdAt(),
  },
  (t) => [
    index("invoice_payments_invoice_idx").on(t.invoiceId),
    index("invoice_payments_org_date_idx").on(t.orgId, t.paymentDate),
    check("invoice_payments_amount_chk", sql`${t.amountMinor} > 0`),
    check(
      "invoice_payments_method_chk",
      sql`${t.method} in ('bank_transfer','cash','card','cheque','online','other')`,
    ),
    check(
      "invoice_payments_reversal_chk",
      sql`(${t.reversedAt} is null) = (${t.reverseReason} is null)`,
    ),
  ],
);

/**
 * A bank statement uploaded as CSV. While `status` is "mapping" the file's text waits in
 * `rawCsv` for the person to confirm which column is which; once imported the text is dropped
 * and the lines live in bank_lines.
 */
export const bankImports = pgTable(
  "bank_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    accountName: text("account_name").notNull(),
    fileName: text("file_name").notNull(),
    status: text("status").notNull().default("mapping"), // mapping | imported
    rawCsv: text("raw_csv"),
    mapping: jsonb("mapping"),
    lineCount: integer("line_count").notNull().default(0),
    skippedCount: integer("skipped_count").notNull().default(0),
    firstDate: date("first_date"),
    lastDate: date("last_date"),
    createdBy: uuid("created_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("bank_imports_org_idx").on(t.orgId, t.createdAt),
    check("bank_imports_status_chk", sql`${t.status} in ('mapping','imported')`),
    check("bank_imports_account_chk", sql`length(${t.accountName}) between 2 and 80`),
    check("bank_imports_csv_size_chk", sql`length(${t.rawCsv}) <= 2000000`),
  ],
);

/**
 * One line of a bank statement. Money in is positive, money out negative. Each line ends up
 * matched to a record that was already in the app, recorded as a new record, or ignored.
 */
export const bankLines = pgTable(
  "bank_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    importId: uuid("import_id")
      .notNull()
      .references(() => bankImports.id, { onDelete: "cascade" }),
    lineDate: date("line_date").notNull(),
    description: text("description").notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    balanceMinor: bigint("balance_minor", { mode: "bigint" }),
    fingerprint: text("fingerprint").notNull(),
    status: text("status").notNull().default("new"), // new | matched | recorded | ignored
    /** What it was matched to or recorded as: an invoice payment or an income/expense record. */
    matchType: text("match_type"),
    matchId: uuid("match_id"),
    handledBy: uuid("handled_by"),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("bank_lines_import_idx").on(t.importId, t.lineDate),
    // the same line isn't imported twice from overlapping statements
    uniqueIndex("bank_lines_fingerprint_uq").on(t.orgId, t.fingerprint),
    // a record matches at most one bank line
    uniqueIndex("bank_lines_match_uq")
      .on(t.matchType, t.matchId)
      .where(sql`${t.matchId} is not null`),
    check("bank_lines_amount_chk", sql`${t.amountMinor} <> 0`),
    check("bank_lines_status_chk", sql`${t.status} in ('new','matched','recorded','ignored')`),
    check(
      "bank_lines_match_chk",
      sql`(${t.matchType} is null) = (${t.matchId} is null) and (${t.matchType} is null or ${t.matchType} in ('invoice_payment','finance_entry')) and ((${t.status} in ('matched','recorded')) = (${t.matchId} is not null))`,
    ),
  ],
);

/**
 * Uploaded files (Blueprint: Files). The bytes live in object storage under `storage_key`;
 * this row is the record of who may see them. A file belongs to one thing (its "owner"):
 * a project, or an income/expense record. Files are added or removed, never edited.
 */
export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ownerType: text("owner_type").notNull(), // project | finance_entry | deal
    ownerId: uuid("owner_id").notNull(),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    uploadedBy: uuid("uploaded_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("files_owner_idx").on(t.orgId, t.ownerType, t.ownerId),
    check("files_owner_type_chk", sql`${t.ownerType} in ('project','finance_entry','deal')`),
    check("files_size_chk", sql`${t.sizeBytes} > 0 and ${t.sizeBytes} <= 10485760`),
  ],
);

/**
 * Leave a person asks for. `halfDays` is the working time it uses, counted in half days
 * (3 days = 6), fixed when the request is made so later changes to the work week don't move it.
 */
export const leaveRequests = pgTable(
  "leave_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    /** "am" or "pm" for half a day, else null. */
    halfDay: text("half_day"),
    halfDays: integer("half_days").notNull(),
    reason: text("reason"),
    status: text("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("leave_requests_org_user_idx").on(t.orgId, t.userId, t.startDate),
    index("leave_requests_org_dates_idx").on(t.orgId, t.startDate, t.endDate),
    check("leave_requests_type_chk", sql`${t.type} in ('annual','casual','sick','unpaid','other')`),
    check(
      "leave_requests_status_chk",
      sql`${t.status} in ('pending','approved','declined','cancelled')`,
    ),
    check("leave_requests_dates_chk", sql`${t.endDate} >= ${t.startDate}`),
    check(
      "leave_requests_half_chk",
      sql`${t.halfDay} is null or (${t.halfDay} in ('am','pm') and ${t.endDate} = ${t.startDate})`,
    ),
    check("leave_requests_days_chk", sql`${t.halfDays} between 1 and 400`),
    check("leave_requests_reason_chk", sql`length(${t.reason}) <= 1000`),
    check("leave_requests_note_chk", sql`length(${t.decisionNote}) <= 500`),
    check(
      "leave_requests_decided_chk",
      sql`${t.status} = 'cancelled' or (${t.status} in ('approved','declined')) = (${t.decidedAt} is not null)`,
    ),
  ],
);

/**
 * A business's departments (Blueprint §18.2 templates): one row per template key, with the name the
 * business uses for it, a manager and whether it is switched on. Templates whose pages don't exist
 * yet still get a row (switched on) so nothing is lost when their pages arrive. A business with no
 * rows (only possible for rows written outside the app) is treated as having every template on.
 */
export const departments = pgTable(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    managerUserId: uuid("manager_user_id").references(() => users.id, { onDelete: "set null" }),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("departments_org_key_uq").on(t.orgId, t.key),
    check("departments_key_chk", sql`${t.key} ~ '^[a-z][a-z0-9_-]{1,39}$'`),
    check("departments_name_chk", sql`length(trim(${t.name})) between 1 and 60`),
    check("departments_admin_on_chk", sql`${t.key} <> 'admin' or ${t.active}`),
  ],
);

/**
 * A follow-up: a call, meeting, email or visit someone must make by a day (Sales & CRM), linked
 * to a deal and/or a client. Done when `doneAt` is set.
 */
export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: text("kind").notNull().default("call"),
    dueDate: date("due_date").notNull(),
    /** "14:30", or null for any time that day. */
    dueTime: text("due_time"),
    dealId: uuid("deal_id").references(() => deals.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
    assigneeId: uuid("assignee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    notes: text("notes"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: uuid("done_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("follow_ups_org_assignee_idx").on(t.orgId, t.assigneeId, t.dueDate),
    index("follow_ups_org_deal_idx").on(t.orgId, t.dealId),
    index("follow_ups_org_contact_idx").on(t.orgId, t.contactId),
    check("follow_ups_title_chk", sql`length(trim(${t.title})) between 1 and 200`),
    check("follow_ups_kind_chk", sql`${t.kind} in ('call','meeting','email','visit','other')`),
    check(
      "follow_ups_time_chk",
      sql`${t.dueTime} is null or ${t.dueTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
    check("follow_ups_notes_chk", sql`length(${t.notes}) <= 1000`),
    check(
      "follow_ups_done_chk",
      sql`(${t.doneAt} is null) = (${t.doneBy} is null) or ${t.doneBy} is null`,
    ),
  ],
);

/**
 * Staff details for one person in one business (People & HR). The first group is the staff
 * directory everyone can see; the private group (personal contact, address, emergency contact, HR
 * notes) is shown only to the person themselves and to people with `hr.staff.manage`.
 */
export const staffProfiles = pgTable(
  "staff_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // directory
    jobTitle: text("job_title"),
    departmentId: uuid("department_id").references(() => departments.id, { onDelete: "set null" }),
    managerUserId: uuid("manager_user_id").references(() => users.id, { onDelete: "set null" }),
    employmentType: text("employment_type"),
    startDate: date("start_date"),
    workPhone: text("work_phone"),
    // private
    personalPhone: text("personal_phone"),
    personalEmail: text("personal_email"),
    homeAddress: text("home_address"),
    emergencyName: text("emergency_name"),
    emergencyRelation: text("emergency_relation"),
    emergencyPhone: text("emergency_phone"),
    hrNotes: text("hr_notes"),
    updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("staff_profiles_org_user_uq").on(t.orgId, t.userId),
    index("staff_profiles_org_manager_idx").on(t.orgId, t.managerUserId),
    check(
      "staff_profiles_type_chk",
      sql`${t.employmentType} is null or ${t.employmentType} in ('full_time','part_time','contract','intern')`,
    ),
    check(
      "staff_profiles_not_own_manager_chk",
      sql`${t.managerUserId} is distinct from ${t.userId}`,
    ),
    check("staff_profiles_title_chk", sql`length(${t.jobTitle}) <= 80`),
    check(
      "staff_profiles_short_chk",
      sql`greatest(length(${t.workPhone}), length(${t.personalPhone}), length(${t.emergencyPhone}), length(${t.emergencyRelation})) <= 40`,
    ),
    check(
      "staff_profiles_mid_chk",
      sql`greatest(length(${t.personalEmail}), length(${t.emergencyName})) <= 120`,
    ),
    check("staff_profiles_address_chk", sql`length(${t.homeAddress}) <= 300`),
    check("staff_profiles_notes_chk", sql`length(${t.hrNotes}) <= 2000`),
  ],
);

/** A day the business is closed or marks: Poya days, public holidays, its own holidays. */
export const publicHolidays = pgTable(
  "public_holidays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("public"),
    /** The business is closed, so leave doesn't count this day. */
    dayOff: boolean("day_off").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("public_holidays_org_date_name_uq").on(t.orgId, t.date, t.name),
    check("public_holidays_name_chk", sql`length(trim(${t.name})) between 1 and 80`),
    check("public_holidays_kind_chk", sql`${t.kind} in ('poya','public','mercantile','company')`),
  ],
);

/** One new person's onboarding checklist. */
export const onboardingChecklists = pgTable(
  "onboarding_checklists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("onboarding_checklists_org_user_uq").on(t.orgId, t.userId)],
);

/**
 * The business's own onboarding checklist: copied for every new person. A business with no rows
 * here uses the usual steps (DEFAULT_ONBOARDING_STEPS) until it changes them.
 */
export const onboardingTemplateSteps = pgTable(
  "onboarding_template_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    owner: text("owner").notNull().default("hr"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("onboarding_template_steps_org_idx").on(t.orgId, t.position),
    check("onboarding_template_steps_label_chk", sql`length(trim(${t.label})) between 1 and 160`),
    check("onboarding_template_steps_owner_chk", sql`${t.owner} in ('hr','person')`),
  ],
);

/** A step on an onboarding checklist, ticked by HR or by the new person. */
export const onboardingSteps = pgTable(
  "onboarding_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    checklistId: uuid("checklist_id")
      .notNull()
      .references(() => onboardingChecklists.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    owner: text("owner").notNull().default("hr"),
    position: integer("position").notNull().default(0),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: uuid("done_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("onboarding_steps_checklist_idx").on(t.checklistId, t.position),
    check("onboarding_steps_label_chk", sql`length(trim(${t.label})) between 1 and 160`),
    check("onboarding_steps_owner_chk", sql`${t.owner} in ('hr','person')`),
  ],
);

/**
 * My space: each person's own to-do list in a business. Private: the database rules only let the
 * person who wrote an item see it, not even the business's Owner.
 */
export const personalTodos = pgTable(
  "personal_todos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    dueOn: date("due_on"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("personal_todos_owner_idx").on(t.orgId, t.userId),
    check("personal_todos_text_chk", sql`length(${t.text}) between 1 and 300`),
  ],
);

/** My space: each person's own notes in a business. Private like their to-dos. */
export const personalNotes = pgTable(
  "personal_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    pinned: boolean("pinned").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("personal_notes_owner_idx").on(t.orgId, t.userId),
    check("personal_notes_title_chk", sql`length(${t.title}) between 1 and 120`),
    check("personal_notes_body_chk", sql`length(${t.body}) <= 20000`),
  ],
);

/**
 * Webhooks out (Integrations → Webhooks): another system's https address that gets events from
 * this business, signed with `secret` (HMAC-SHA256) so it can trust them.
 */
export const webhookEndpoints = pgTable(
  "webhook_endpoints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    description: text("description"),
    // which events it gets, e.g. {task.created, sale.recorded}
    events: text("events").array().notNull(),
    // "whsec_…": shown once, used to sign every delivery
    secret: text("secret").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("webhook_endpoints_org_idx").on(t.orgId),
    check("webhook_endpoints_url_chk", sql`${t.url} like 'https://%' and length(${t.url}) <= 500`),
    check("webhook_endpoints_description_chk", sql`length(${t.description}) <= 120`),
  ],
);

/** One event to send to one endpoint, with its tries. Sent right after the change, retried later. */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => webhookEndpoints.id, { onDelete: "cascade" }),
    // the same for every endpoint that gets this event, so receivers can skip repeats
    eventId: uuid("event_id").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull().default("pending"), // pending | delivered | failed
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lastStatusCode: integer("last_status_code"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [
    index("webhook_deliveries_due_idx").on(t.orgId, t.status, t.nextAttemptAt),
    index("webhook_deliveries_endpoint_idx").on(t.endpointId, t.createdAt),
    check("webhook_deliveries_status_chk", sql`${t.status} in ('pending','delivered','failed')`),
  ],
);

/**
 * A person's private calendar link (Calendar → Add to Google Calendar): Google, Apple or Outlook
 * fetch their events and task due dates from it. Only a hash of the link's secret is kept.
 */
export const calendarFeeds = pgTable(
  "calendar_feeds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  },
  (t) => [
    // one link per person per business: a new one replaces the old
    uniqueIndex("calendar_feeds_owner_uq").on(t.orgId, t.userId),
    uniqueIndex("calendar_feeds_token_uq").on(t.tokenHash),
  ],
);

/**
 * The bell: things that need one person's attention in one business ("Kasun gave you a task",
 * "Dilini asked for leave", "INV-0012 is overdue"). Only the person can see or clear their own;
 * anyone in the business can create one for a teammate (the app does it when something happens).
 * `dedupeKey` stops the daily checks from saying the same thing twice.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** task_assigned | task_comment | task_review | leave_request | leave_decided | onboarding | deal_assigned | invoice_overdue | due_today | low_stock */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href").notNull(),
    /** Who caused it (null for the app's own daily checks). */
    actorUserId: uuid("actor_user_id"),
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    index("notifications_inbox_idx").on(t.orgId, t.userId, t.createdAt),
    uniqueIndex("notifications_dedupe_uq")
      .on(t.orgId, t.userId, t.dedupeKey)
      .where(sql`${t.dedupeKey} is not null`),
    check("notifications_title_chk", sql`length(${t.title}) between 1 and 200`),
    check("notifications_body_chk", sql`length(${t.body}) <= 300`),
    check("notifications_href_chk", sql`${t.href} like '/%'`),
  ],
);

/** The last day the daily checks (overdue invoices, things due today, low stock) ran for a business. */
export const orgDailyRuns = pgTable("org_daily_runs", {
  orgId: uuid("org_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  ranOn: date("ran_on").notNull(),
});
