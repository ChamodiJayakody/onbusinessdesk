/**
 * People & HR: staff details, public holidays and onboarding checklists. Pure data and functions;
 * no database. Dates are YYYY-MM-DD.
 */

// ---------- staff details ----------

export const EMPLOYMENT_TYPES = ["full_time", "part_time", "contract", "intern"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  full_time: "Full time",
  part_time: "Part time",
  contract: "Contract",
  intern: "Intern",
};

export const isEmploymentType = (v: string): v is EmploymentType =>
  (EMPLOYMENT_TYPES as readonly string[]).includes(v);

/** How long someone has worked here: "3 years 2 months", "5 months", "Less than a month". */
export function serviceLength(startDate: string, today: string): string {
  if (startDate > today) return "Not started yet";
  const [sy, sm, sd] = startDate.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  let months = (ty - sy) * 12 + (tm - sm) - (td < sd ? 1 : 0);
  if (months < 1) return "Less than a month";
  const years = Math.floor(months / 12);
  months -= years * 12;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? "" : "s"}` : "");
  return [part(years, "year"), part(months, "month")].filter(Boolean).join(" ");
}

// ---------- public holidays ----------

export const HOLIDAY_KINDS = ["poya", "public", "mercantile", "company"] as const;
export type HolidayKind = (typeof HOLIDAY_KINDS)[number];

export const HOLIDAY_KIND_LABELS: Record<HolidayKind, string> = {
  poya: "Full moon Poya day",
  public: "Public holiday",
  mercantile: "Public and mercantile holiday",
  company: "Business holiday",
};

export const isHolidayKind = (v: string): v is HolidayKind =>
  (HOLIDAY_KINDS as readonly string[]).includes(v);

export type HolidayPreset = { date: string; name: string; kind: Exclude<HolidayKind, "company"> };

/**
 * Sri Lanka's gazetted holidays. 2026: Government Printing Department calendar; 2027: Extraordinary
 * Gazette No. 2493/05. Mercantile holidays are the ones private shop and office staff get by law;
 * the government can still move a day by gazette notice, so businesses can edit every row.
 */
export const SRI_LANKA_HOLIDAYS: Record<number, HolidayPreset[]> = {
  2026: [
    { date: "2026-01-03", name: "Duruthu Full Moon Poya Day", kind: "poya" },
    { date: "2026-01-15", name: "Tamil Thai Pongal Day", kind: "mercantile" },
    { date: "2026-02-01", name: "Navam Full Moon Poya Day", kind: "poya" },
    { date: "2026-02-04", name: "Independence Day", kind: "mercantile" },
    { date: "2026-02-15", name: "Mahasivarathri Day", kind: "public" },
    { date: "2026-03-02", name: "Medin Full Moon Poya Day", kind: "poya" },
    { date: "2026-03-21", name: "Id-Ul-Fitr (Ramazan Festival Day)", kind: "public" },
    { date: "2026-04-01", name: "Bak Full Moon Poya Day", kind: "poya" },
    { date: "2026-04-03", name: "Good Friday", kind: "public" },
    { date: "2026-04-13", name: "Day before Sinhala and Tamil New Year", kind: "mercantile" },
    { date: "2026-04-14", name: "Sinhala and Tamil New Year Day", kind: "mercantile" },
    { date: "2026-05-01", name: "Vesak Full Moon Poya Day", kind: "poya" },
    { date: "2026-05-01", name: "May Day", kind: "mercantile" },
    { date: "2026-05-02", name: "Day after Vesak Full Moon Poya Day", kind: "mercantile" },
    { date: "2026-05-28", name: "Id-Ul-Alha (Hadji Festival Day)", kind: "public" },
    { date: "2026-05-30", name: "Adhi Poson Full Moon Poya Day", kind: "poya" },
    { date: "2026-06-29", name: "Poson Full Moon Poya Day", kind: "poya" },
    { date: "2026-07-29", name: "Esala Full Moon Poya Day", kind: "poya" },
    { date: "2026-08-26", name: "Milad-Un-Nabi (Holy Prophet's Birthday)", kind: "mercantile" },
    { date: "2026-08-27", name: "Nikini Full Moon Poya Day", kind: "poya" },
    { date: "2026-09-26", name: "Binara Full Moon Poya Day", kind: "poya" },
    { date: "2026-10-25", name: "Vap Full Moon Poya Day", kind: "poya" },
    { date: "2026-11-08", name: "Deepavali Festival Day", kind: "public" },
    { date: "2026-11-24", name: "Il Full Moon Poya Day", kind: "poya" },
    { date: "2026-12-23", name: "Unduvap Full Moon Poya Day", kind: "poya" },
    { date: "2026-12-25", name: "Christmas Day", kind: "mercantile" },
  ],
  2027: [
    { date: "2027-01-15", name: "Tamil Thai Pongal Day", kind: "mercantile" },
    { date: "2027-01-22", name: "Duruthu Full Moon Poya Day", kind: "poya" },
    { date: "2027-02-04", name: "Independence Day", kind: "mercantile" },
    { date: "2027-02-20", name: "Navam Full Moon Poya Day", kind: "poya" },
    { date: "2027-03-06", name: "Mahasivarathri Day", kind: "public" },
    { date: "2027-03-10", name: "Id-Ul-Fitr (Ramazan Festival Day)", kind: "public" },
    { date: "2027-03-22", name: "Medin Full Moon Poya Day", kind: "poya" },
    { date: "2027-03-26", name: "Good Friday", kind: "public" },
    { date: "2027-04-13", name: "Day before Sinhala and Tamil New Year", kind: "mercantile" },
    { date: "2027-04-14", name: "Sinhala and Tamil New Year Day", kind: "mercantile" },
    { date: "2027-04-20", name: "Bak Full Moon Poya Day", kind: "poya" },
    { date: "2027-05-01", name: "May Day", kind: "mercantile" },
    { date: "2027-05-17", name: "Id-Ul-Alha (Hadji Festival Day)", kind: "public" },
    { date: "2027-05-19", name: "Vesak Full Moon Poya Day", kind: "poya" },
    { date: "2027-05-20", name: "Day after Vesak Full Moon Poya Day", kind: "mercantile" },
    { date: "2027-06-18", name: "Poson Full Moon Poya Day", kind: "poya" },
    { date: "2027-07-18", name: "Esala Full Moon Poya Day", kind: "poya" },
    { date: "2027-08-15", name: "Milad-Un-Nabi (Holy Prophet's Birthday)", kind: "mercantile" },
    { date: "2027-08-16", name: "Nikini Full Moon Poya Day", kind: "poya" },
    { date: "2027-09-15", name: "Binara Full Moon Poya Day", kind: "poya" },
    { date: "2027-10-15", name: "Vap Full Moon Poya Day", kind: "poya" },
    { date: "2027-10-28", name: "Deepavali Festival Day", kind: "public" },
    { date: "2027-11-13", name: "Il Full Moon Poya Day", kind: "poya" },
    { date: "2027-12-13", name: "Unduvap Full Moon Poya Day", kind: "poya" },
    { date: "2027-12-25", name: "Christmas Day", kind: "mercantile" },
  ],
};

/** Which preset days a business closes on: every gazetted day, or only Poya and mercantile days. */
export const HOLIDAY_SETS = ["all", "poya_mercantile"] as const;
export type HolidaySet = (typeof HOLIDAY_SETS)[number];

export const HOLIDAY_SET_LABELS: Record<HolidaySet, string> = {
  all: "We close on every public holiday",
  poya_mercantile: "We close on Poya and mercantile holidays only",
};

/** Is the business closed on this preset day, for the set it chose? */
export const closedOn = (kind: HolidayKind, set: HolidaySet) => set === "all" || kind !== "public";

// ---------- onboarding ----------

/** Who ticks an onboarding step off: whoever runs HR, or the new person themselves. */
export const ONBOARDING_OWNERS = ["hr", "person"] as const;
export type OnboardingOwner = (typeof ONBOARDING_OWNERS)[number];

/** The starting steps of a new checklist; each business edits them per person. */
export const DEFAULT_ONBOARDING_STEPS: { label: string; owner: OnboardingOwner }[] = [
  { label: "Signed appointment letter received", owner: "hr" },
  { label: "Copy of NIC and bank details collected", owner: "hr" },
  { label: "Registered for EPF and ETF", owner: "hr" },
  { label: "Invited to onbusinessdesk and given the right role", owner: "hr" },
  { label: "Laptop, email and other accounts ready", owner: "hr" },
  { label: "Fill in your contact and emergency details", owner: "person" },
  { label: "Read the user manual and the leave rules", owner: "person" },
  { label: "Meet the team and your manager", owner: "person" },
  { label: "First-month check-in with your manager", owner: "hr" },
];

export const MAX_ONBOARDING_STEPS = 40;
